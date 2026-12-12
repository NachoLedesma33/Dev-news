import asyncio
import html
import json
import re
import threading
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlparse

import httpx
from httpx import HTTPError

BASE_URL = "https://hacker-news.firebaseio.com/v0"
ALGOLIA_URL = "https://hn.algolia.com/api/v1/search"
FEED_ENDPOINTS = {
    "top": "topstories",
    "new": "newstories",
    "best": "beststories",
    "ask": "askstories",
    "show": "showstories",
    "job": "jobstories",
}
# Algolia tags per feed (verified live: story / ask_hn / show_hn / job)
SEARCH_TAGS = {
    "top": "story",
    "new": "story",
    "best": "story",
    "ask": "ask_hn",
    "show": "show_hn",
    "job": "job",
}
STORY_CACHE: dict[int, dict] = {}
CACHE_TTL_SECONDS = 120
_cache_timestamp: float = 0.0
_cache_lock = threading.Lock()
CONCURRENCY_LIMIT = 10


def _clear_expired_cache() -> None:
    global _cache_timestamp
    with _cache_lock:
        now = datetime.now(tz=timezone.utc).timestamp()
        if now - _cache_timestamp > CACHE_TTL_SECONDS:
            STORY_CACHE.clear()
            _cache_timestamp = now


_TAG_RE = re.compile(r"<[^>]*>")


def strip_html(raw: str) -> str:
    """HN text/title arrive HTML-encoded. Strip tags + decode entities (parity with Next route)."""
    return re.sub(r"\s+", " ", html.unescape(_TAG_RE.sub(" ", raw))).strip()


async def fetch_top_story_ids(client: httpx.AsyncClient, feed: str = "top") -> list[int]:
    endpoint = FEED_ENDPOINTS.get(feed, "topstories")
    resp = await client.get(f"{BASE_URL}/{endpoint}.json")
    resp.raise_for_status()
    try:
        return resp.json()
    except (json.JSONDecodeError, ValueError):
        return []


async def fetch_story(client: httpx.AsyncClient, story_id: int, sem: asyncio.Semaphore) -> dict | None:
    async with sem:
        if story_id in STORY_CACHE:
            return STORY_CACHE[story_id]

        try:
            resp = await client.get(f"{BASE_URL}/item/{story_id}.json")
            resp.raise_for_status()
            try:
                data: dict | None = resp.json()
            except (json.JSONDecodeError, ValueError):
                return None
            if data and data.get("type") in ("story", "job") and data.get("title"):
                STORY_CACHE[story_id] = data
                return data
        except HTTPError:
            pass
        return None


async def get_top_stories(limit: int = 30, feed: str = "top") -> list[dict]:
    _clear_expired_cache()

    sem = asyncio.Semaphore(CONCURRENCY_LIMIT)

    async with httpx.AsyncClient(timeout=8.0) as client:
        ids = await fetch_top_story_ids(client, feed)

        tasks = [fetch_story(client, sid, sem) for sid in ids[:limit]]
        results = await asyncio.gather(*tasks)

    # Preserve HN ranking order (feeds are already ranked) — do NOT re-sort by time.
    items = [r for r in results if r is not None]
    for item in items:
        if item.get("title"):
            item["title"] = strip_html(item["title"])
        if item.get("text"):
            item["text"] = strip_html(item["text"])
    return items


def _epoch_from_iso(value: str | None) -> int:
    if not value:
        return 0
    try:
        return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return 0


async def search_stories(query: str, feed: str = "top", limit: int = 30) -> list[dict]:
    """HN full-text search via Algolia, normalized to the same raw shape as Firebase items."""
    tag = SEARCH_TAGS.get(feed, "story")
    async with httpx.AsyncClient(timeout=8.0) as client:
        resp = await client.get(
            ALGOLIA_URL,
            params={"query": query, "tags": tag, "hitsPerPage": limit},
        )
        resp.raise_for_status()
        try:
            body = resp.json()
        except (json.JSONDecodeError, ValueError):
            return []

    items: list[dict] = []
    for hit in body.get("hits", []):
        title = hit.get("title")
        if not title:
            continue
        text = hit.get("story_text") or hit.get("text")
        items.append(
            {
                "id": int(hit["objectID"]),
                "title": strip_html(title),
                "score": hit.get("points") or 0,
                "by": hit.get("author") or "unknown",
                "time": _epoch_from_iso(hit.get("created_at")),
                "url": hit.get("url"),
                "text": strip_html(text) if text else None,
                "descendants": hit.get("num_comments") or 0,
                "type": "story",
            }
        )
    return items


# --- Slice 3: Lobsters / DEV.to / GitHub Releases / RSS (parity with Next route) ---

USER_AGENT = "DevNews/1.0 (+https://github.com/NachoLedesma33)"
LOBSTERS_URL = "https://lobste.rs/hottest.json"
DEVTO_URL = "https://dev.to/api/articles"
GITHUB_REPOS = [
    "vercel/next.js",
    "react/react",
    "nodejs/node",
    "astral-sh/uv",
    "rust-lang/rust",
    "tailwindlabs/tailwindcss",
]
RSS_FEEDS = [
    ("Rust Blog", "https://blog.rust-lang.org/feed.xml"),
    ("Vercel", "https://vercel.com/changelog/feed.xml"),
    ("Python Insider", "https://blog.python.org/feeds/posts/default"),
    ("Cloudflare Blog", "https://blog.cloudflare.com/rss/"),
    ("OpenAI", "https://openai.com/news/rss.xml"),
    ("GitHub Changelog", "https://github.blog/changelog/feed/"),
]
_PRERELEASE_TAG_RE = re.compile(r"-(alpha|beta|rc|canary|nightly|dev|pre)(\.|$)", re.IGNORECASE)


def _truncate(raw: str | None, limit: int = 500) -> str | None:
    if not raw:
        return None
    clean = strip_html(raw)
    if not clean:
        return None
    return clean[:limit].rstrip() + "…" if len(clean) > limit else clean


def _matches(query: str, *fields: str | None) -> bool:
    if not query:
        return True
    q = query.lower()
    return any(q in (f or "").lower() for f in fields)


async def _get_json(client: httpx.AsyncClient, url: str, params: dict | None = None):
    resp = await client.get(url, params=params)
    resp.raise_for_status()
    return resp.json()


async def fetch_lobsters(query: str = "") -> list[dict]:
    async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
        data = await _get_json(client, LOBSTERS_URL)
    items: list[dict] = []
    for it in data or []:
        if not it.get("title") or not it.get("short_id"):
            continue
        if not _matches(query, it.get("title"), it.get("description_plain"), " ".join(it.get("tags") or [])):
            continue
        url = it.get("url") or it.get("comments_url")
        user = it.get("submitter_user") or "unknown"
        items.append(
            {
                "id": f"lobsters:{it['short_id']}",
                "source": "lobsters",
                "title": strip_html(it["title"]),
                "points": it.get("score") or 0,
                "scoreLabel": "score",
                "author": user,
                "authorUrl": f"https://lobste.rs/~{user}" if user != "unknown" else None,
                "time": _epoch_from_iso(it.get("created_at")),
                "url": url,
                "text": _truncate(it.get("description_plain") or it.get("description")),
                "comments": it.get("comment_count") or 0,
                "discussUrl": it.get("comments_url"),
            }
        )
    return items[:30]


async def fetch_devto(query: str = "") -> list[dict]:
    # DEV.to public API has no reliable full-text search param — fetch a wide top slice and filter here.
    per_page = 100 if query else 30
    async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
        data = await _get_json(client, DEVTO_URL, params={"top": 7, "per_page": per_page})
    items: list[dict] = []
    for a in data or []:
        if not a.get("title"):
            continue
        if not _matches(query, a.get("title"), a.get("description"), " ".join(a.get("tag_list") or [])):
            continue
        username = (a.get("user") or {}).get("username") or "unknown"
        items.append(
            {
                "id": f"devto:{a['id']}",
                "source": "devto",
                "title": strip_html(a["title"]),
                "points": a.get("positive_reactions_count") or a.get("public_reactions_count") or 0,
                "scoreLabel": "reactions",
                "author": username,
                "authorUrl": f"https://dev.to/{username}",
                "time": _epoch_from_iso(a.get("published_at") or a.get("created_at")),
                "url": a.get("url"),
                "text": _truncate(a.get("description")),
                "comments": a.get("comments_count") or 0,
                "discussUrl": a.get("url"),
                "image": a.get("cover_image"),
            }
        )
    return items[:30]


async def fetch_github_releases(query: str = "") -> list[dict]:
    # 15s timeout: React's 50-release payload is large and slow under concurrency.
    async with httpx.AsyncClient(
        timeout=15.0, follow_redirects=True, headers={"user-agent": USER_AGENT, "accept": "application/vnd.github+json"}
    ) as client:
        results = await asyncio.gather(
            *[_get_json(client, f"https://api.github.com/repos/{repo}/releases", {"per_page": 50}) for repo in GITHUB_REPOS],
            return_exceptions=True,
        )
    collected: list[dict] = []
    for repo, result in zip(GITHUB_REPOS, results, strict=False):
        if isinstance(result, Exception) or not isinstance(result, list):
            continue
        for rel in result:
            tag = rel.get("tag_name")
            # Some repos (Node) publish alphas without the prerelease flag — filter by tag too.
            if not tag or rel.get("draft") or rel.get("prerelease") or _PRERELEASE_TAG_RE.search(tag):
                continue
            name = (rel.get("name") or "").strip()
            title = f"{repo}: {strip_html(name)}" if name and name != tag else f"{repo} {tag}"
            text = _truncate(rel.get("body"))
            if not _matches(query, title, text, repo):
                continue
            collected.append(
                {
                    "id": f"github:{repo}@{tag}",
                    "source": "github",
                    "title": title,
                    "points": 0,
                    "scoreLabel": None,
                    "author": repo,
                    "authorUrl": f"https://github.com/{repo}",
                    "time": _epoch_from_iso(rel.get("published_at") or rel.get("created_at")),
                    "url": rel.get("html_url"),
                    "text": text,
                    "comments": 0,
                    "discussUrl": None,
                }
            )
    if not collected:
        raise RuntimeError("GitHub releases unavailable")
    collected.sort(key=lambda x: x["time"], reverse=True)
    # Cap per repo so high-frequency repos (uv, Node) don't crowd out the rest.
    capped: list[dict] = []
    counts: dict[str, int] = {}
    for item in collected:
        counts[item["author"]] = counts.get(item["author"], 0) + 1
        if counts[item["author"]] <= 6:
            capped.append(item)
    return capped[:30]


def _xml_tag_text(block: str, names: list[str]) -> str | None:
    for name in names:
        m = re.search(rf"<{re.escape(name)}[^>]*>(.*?)</{re.escape(name)}>", block, re.IGNORECASE | re.DOTALL)
        if m:
            unwrapped = re.sub(r"<!\[CDATA\[(.*?)\]\]>", r"\1", m.group(1), flags=re.DOTALL)
            clean = strip_html(unwrapped)
            if clean:
                return clean
    return None


def _xml_link(block: str) -> str | None:
    m = re.search(r"<link[^>]*>([^<\s]+)</link>", block, re.IGNORECASE)
    if m:
        return m.group(1).strip()
    hrefs = re.findall(r'<link[^>]*href="([^"]+)"', block, re.IGNORECASE)
    for h in hrefs:
        if not re.search(r"feed\.xml|/atom$|rss", h, re.IGNORECASE):
            return h
    return hrefs[0] if hrefs else None


def _hash_id(raw: str) -> str:
    h = 5381
    for ch in raw:
        h = ((h << 5) + h + ord(ch)) & 0xFFFFFFFF
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    if h == 0:
        return "0"
    out = ""
    while h:
        out = digits[h % 36] + out
        h //= 36
    return out


def _epoch_from_date_string(value: str | None) -> int:
    if not value:
        return 0
    try:
        dt = parsedate_to_datetime(value)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except (TypeError, ValueError):
        return _epoch_from_iso(value)


def _parse_feed_xml(xml: str, feed_name: str) -> list[dict]:
    items: list[dict] = []
    for m in re.finditer(r"<(item|entry)[\s>].*?</\1>", xml, re.IGNORECASE | re.DOTALL):
        block = m.group(0)
        title = _xml_tag_text(block, ["title"])
        link = _xml_link(block)
        if not title or not link:
            continue
        guid = _xml_tag_text(block, ["guid", "id"]) or link
        host = urlparse(link).hostname or "rss"
        if host.startswith("www."):
            host = host[4:]
        items.append(
            {
                "id": f"rss:{host}:{_hash_id(f'{link}|{guid}')}",
                "source": "rss",
                "title": title,
                "points": 0,
                "scoreLabel": None,
                "author": feed_name,
                "authorUrl": None,
                "time": _epoch_from_date_string(_xml_tag_text(block, ["pubDate", "published", "updated", "dc:date"])),
                "url": link,
                "text": _truncate(_xml_tag_text(block, ["description", "summary", "content:encoded"]), 400),
                "comments": 0,
                "discussUrl": None,
            }
        )
    return items


async def _fetch_one_feed(name: str, url: str) -> list[dict]:
    # Vercel's feed 308-redirects to /atom — fetch() in the Next route follows redirects natively.
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers={"user-agent": USER_AGENT}) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        return _parse_feed_xml(resp.text[:2_000_000], name)


async def fetch_rss(query: str = "") -> list[dict]:
    results = await asyncio.gather(*[_fetch_one_feed(n, u) for n, u in RSS_FEEDS], return_exceptions=True)
    items: list[dict] = []
    for r in results:
        if isinstance(r, Exception):
            continue
        items.extend(r)
    if not items:
        raise RuntimeError("RSS feeds unavailable")
    items.sort(key=lambda x: x["time"], reverse=True)
    # Cap per feed so prolific feeds (OpenAI) don't crowd out quieter ones (Rust, Python).
    capped: list[dict] = []
    counts: dict[str, int] = {}
    for item in items:
        counts[item["author"]] = counts.get(item["author"], 0) + 1
        if counts[item["author"]] <= 8:
            capped.append(item)
    return [i for i in capped if _matches(query, i["title"], i.get("text"), i["author"])][:30]
