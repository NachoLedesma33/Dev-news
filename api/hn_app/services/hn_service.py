import asyncio
import html
import json
import os
import re
import threading
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote, urlparse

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
PAGE_SIZE = 30
MAX_COMMENTS = 40
MAX_COMMENT_DEPTH = 2
SINCE_SECONDS = {"all": 0, "24h": 86_400, "7d": 604_800, "30d": 2_592_000}


def _since_cutoff(since: str) -> int:
    seconds = SINCE_SECONDS.get(since, 0)
    return int(datetime.now(tz=timezone.utc).timestamp()) - seconds if seconds else 0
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


async def get_top_stories(limit: int = PAGE_SIZE, feed: str = "top", page: int = 1, since: str = "all") -> list[dict]:
    _clear_expired_cache()

    sem = asyncio.Semaphore(CONCURRENCY_LIMIT)

    async with httpx.AsyncClient(timeout=8.0) as client:
        ids = await fetch_top_story_ids(client, feed)

        if since == "all":
            offset = (page - 1) * PAGE_SIZE
            tasks = [fetch_story(client, sid, sem) for sid in ids[offset : offset + limit]]
            results = await asyncio.gather(*tasks)
            items = [r for r in results if r is not None]
        else:
            # Date-filtered pages are windows over the filtered ranking: scan ranked
            # ids in chunks until this page is full, keeping HN order.
            cutoff = _since_cutoff(since)
            target = page * PAGE_SIZE
            collected: list[dict] = []
            for start in range(0, len(ids), 60):
                if len(collected) >= target:
                    break
                batch = await asyncio.gather(*[fetch_story(client, sid, sem) for sid in ids[start : start + 60]])
                for item in batch:
                    if item is None or (item.get("time") or 0) < cutoff:
                        continue
                    collected.append(item)
                    if len(collected) >= target:
                        break
            items = collected[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]

    # Preserve HN ranking order (feeds are already ranked) — do NOT re-sort by time.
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


async def search_stories(query: str, feed: str = "top", limit: int = PAGE_SIZE, page: int = 1, since: str = "all") -> list[dict]:
    """HN full-text search via Algolia, normalized to the same raw shape as Firebase items."""
    tag = SEARCH_TAGS.get(feed, "story")
    params: dict[str, object] = {"query": query, "tags": tag, "hitsPerPage": limit, "page": page - 1}  # Algolia is 0-based
    if since != "all":
        # HN Algolia hits carry created_at_i (epoch seconds) — filter server-side.
        params["numericFilters"] = f"created_at_i >= {_since_cutoff(since)}"
    async with httpx.AsyncClient(timeout=8.0) as client:
        resp = await client.get(ALGOLIA_URL, params=params)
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
    "denoland/deno",
    "oven-sh/bun",
    "astral-sh/ruff",
]
RSS_FEEDS = [
    ("Rust Blog", "https://blog.rust-lang.org/feed.xml"),
    ("Vercel", "https://vercel.com/changelog/feed.xml"),
    ("Python Insider", "https://blog.python.org/feeds/posts/default"),
    ("Cloudflare Blog", "https://blog.cloudflare.com/rss/"),
    ("OpenAI", "https://openai.com/news/rss.xml"),
    ("GitHub Changelog", "https://github.blog/changelog/feed/"),
    ("Smashing Magazine", "https://www.smashingmagazine.com/feed/"),
    ("Ars Technica", "https://arstechnica.com/feed/"),
    ("CSS-Tricks", "https://css-tricks.com/feed/"),
    ("Real Python", "https://realpython.com/atom.xml"),
    ("Kubernetes Blog", "https://kubernetes.io/feed.xml"),
    ("Docker Blog", "https://www.docker.com/blog/feed/"),
]
_PRERELEASE_TAG_RE = re.compile(r"-(alpha|beta|rc|canary|nightly|dev|pre)(\.|$)", re.IGNORECASE)


def _truncate(raw: str | None, limit: int = 500) -> str | None:
    if not raw:
        return None
    clean = strip_html(raw)
    if not clean:
        return None
    return clean[:limit].rstrip() + "…" if len(clean) > limit else clean


_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]*\)")
_MD_REFLINK_RE = re.compile(r"\[([^\]]+)\]\[[^\]]*\]")
_MD_IMG_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")


def _strip_markdown(raw: str) -> str:
    """Release bodies arrive as Markdown — keep readable plain text, drop syntax + link URLs."""
    text = _MD_IMG_RE.sub(" ", raw)
    text = _MD_LINK_RE.sub(r"\1", text)
    text = _MD_REFLINK_RE.sub(r"\1", text)
    text = re.sub(r"(?m)^\s{0,3}#{1,6}\s+", "", text)
    text = re.sub(r"(?m)^\s{0,3}>\s?", "", text)
    text = re.sub(r"(?m)^\s*(---+|\*\*\*+|___+)\s*$", " ", text)
    text = re.sub(r"(\*\*|__)(.*?)\1", r"\2", text)
    text = re.sub(r"~~(.*?)~~", r"\1", text)
    text = re.sub(r"`{1,3}([^`]*)`{1,3}", r"\1", text)
    text = re.sub(r"(\*|_)(.*?)\1", r"\2", text)
    return text


def _matches(query: str, *fields: str | None) -> bool:
    if not query:
        return True
    q = query.lower()
    return any(q in (f or "").lower() for f in fields)


async def _get_json(client: httpx.AsyncClient, url: str, params: dict | None = None):
    resp = await client.get(url, params=params)
    resp.raise_for_status()
    return resp.json()


def _github_headers() -> dict[str, str]:
    headers = {"user-agent": USER_AGENT, "accept": "application/vnd.github+json"}
    # Optional server-side token raises GitHub API limit from 60/h/IP to 5000/h.
    token = os.getenv("GITHUB_TOKEN")
    if token:
        headers["authorization"] = f"Bearer {token}"
    return headers


def _map_lobsters_item(it: dict, detail: bool = False) -> dict:
    url = it.get("url") or it.get("comments_url")
    user = it.get("submitter_user") or "unknown"
    return {
        "id": f"lobsters:{it['short_id']}",
        "source": "lobsters",
        "title": strip_html(it.get("title") or ""),
        "points": it.get("score") or 0,
        "scoreLabel": "score",
        "author": user,
        "authorUrl": f"https://lobste.rs/~{user}" if user != "unknown" else None,
        "time": _epoch_from_iso(it.get("created_at")),
        "url": url,
        "text": _truncate(it.get("description_plain") or it.get("description"), 8000 if detail else 500),
        "comments": it.get("comment_count") or 0,
        "discussUrl": it.get("comments_url"),
    }


async def fetch_lobsters(query: str = "", page: int = 1, since: str = "all") -> list[dict]:
    # hottest.json ignores ?page= (verified live: page 2 returns page 1) — single page only.
    if page > 1:
        return []
    async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
        data = await _get_json(client, LOBSTERS_URL)
    items: list[dict] = []
    for it in data or []:
        if not it.get("title") or not it.get("short_id"):
            continue
        if not _matches(query, it.get("title"), it.get("description_plain"), " ".join(it.get("tags") or [])):
            continue
        items.append(_map_lobsters_item(it))
    if since != "all":
        cutoff = _since_cutoff(since)
        items = [i for i in items if i["time"] >= cutoff]
    return items[:PAGE_SIZE]


def _map_dev_article(a: dict, detail: bool = False) -> dict:
    username = (a.get("user") or {}).get("username") or "unknown"
    # Detail gets the full body (HTML stripped; markdown fallback passed through _strip_markdown).
    if detail:
        raw = a.get("body_html")
        if not raw and a.get("body_markdown"):
            raw = _strip_markdown(a["body_markdown"])
        text = _truncate(raw or a.get("description"), 8000)
    else:
        text = _truncate(a.get("description"))
    return {
        "id": f"devto:{a['id']}",
        "source": "devto",
        "title": strip_html(a.get("title") or ""),
        "points": a.get("positive_reactions_count") or a.get("public_reactions_count") or 0,
        "scoreLabel": "reactions",
        "author": username,
        "authorUrl": f"https://dev.to/{username}",
        "time": _epoch_from_iso(a.get("published_at") or a.get("created_at")),
        "url": a.get("url"),
        "text": text,
        "comments": a.get("comments_count") or 0,
        "discussUrl": a.get("url"),
        "image": a.get("cover_image"),
    }


async def fetch_devto(query: str = "", page: int = 1, since: str = "all") -> list[dict]:
    # DEV.to public API has no reliable full-text search or date param — fetch wide top slices and filter here.
    def to_items(data: list) -> list[dict]:
        out: list[dict] = []
        for a in data:
            if not isinstance(a, dict) or not a.get("title"):
                continue
            if not _matches(query, a.get("title"), a.get("description"), " ".join(a.get("tag_list") or [])):
                continue
            out.append(_map_dev_article(a))
        return out

    if since == "all":
        per_page = 100 if query else PAGE_SIZE
        async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
            data = await _get_json(client, DEVTO_URL, params={"top": 7, "per_page": per_page, "page": page})
        return to_items(data if isinstance(data, list) else [])[:PAGE_SIZE]

    # Filtered pages are windows over the filtered list: scan upstream pages until
    # this page is full (cap 3 pages = 300 candidates to bound latency).
    cutoff = _since_cutoff(since)
    target = page * PAGE_SIZE
    collected: list[dict] = []
    async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
        for upstream_page in range(1, 4):
            if len(collected) >= target:
                break
            try:
                data = await _get_json(client, DEVTO_URL, params={"top": 7, "per_page": 100, "page": upstream_page})
            except Exception as exc:  # noqa: BLE001 — mirror TS: first page outage is an error, later pages just stop the scan
                if upstream_page == 1:
                    raise RuntimeError("DEV.to articles unavailable") from exc
                break
            if not isinstance(data, list) or not data:
                break
            collected.extend(i for i in to_items(data) if i["time"] >= cutoff)
    return collected[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]


def _map_github_release(repo: str, rel: dict, detail: bool = False) -> dict:
    tag = rel.get("tag_name") or ""
    name = (rel.get("name") or "").strip()
    title = f"{repo}: {strip_html(name)}" if name and name != tag else f"{repo} {tag}"
    return {
        "id": f"github:{repo}@{tag}",
        "source": "github",
        "title": title,
        "points": 0,
        "scoreLabel": None,
        "author": repo,
        "authorUrl": f"https://github.com/{repo}",
        "time": _epoch_from_iso(rel.get("published_at") or rel.get("created_at")),
        "url": rel.get("html_url"),
        "text": _truncate(_strip_markdown(rel["body"]), 8000 if detail else 500) if rel.get("body") else None,
        "comments": 0,
        "discussUrl": None,
    }


async def fetch_github_releases(query: str = "", page: int = 1, since: str = "all") -> list[dict]:
    # 15s timeout: React's 50-release payload is large and slow under concurrency.
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, headers=_github_headers()) as client:
        results = await asyncio.gather(
            *[_get_json(client, f"https://api.github.com/repos/{repo}/releases", {"per_page": 50, "page": page}) for repo in GITHUB_REPOS],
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
            item = _map_github_release(repo, rel)
            if not _matches(query, item["title"], item.get("text"), repo):
                continue
            collected.append(item)
    if not collected:
        # Beyond the last upstream page is an empty page, not an outage.
        if page > 1:
            return []
        raise RuntimeError("GitHub releases unavailable")
    collected.sort(key=lambda x: x["time"], reverse=True)
    # Cap per repo so high-frequency repos (uv, Node) don't crowd out the rest.
    capped: list[dict] = []
    counts: dict[str, int] = {}
    for item in collected:
        counts[item["author"]] = counts.get(item["author"], 0) + 1
        if counts[item["author"]] <= 6:
            capped.append(item)
    if since != "all":
        cutoff = _since_cutoff(since)
        capped = [i for i in capped if i["time"] >= cutoff]
    return capped[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]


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


def _xml_image(block: str) -> str | None:
    m = re.search(r'<media:(?:content|thumbnail)[^>]*\burl="([^"]+)"', block, re.IGNORECASE)
    if m:
        return m.group(1)
    for enc in re.finditer(r"<enclosure\b[^>]*>", block, re.IGNORECASE):
        tag = enc.group(0)
        if not re.search(r'\btype="image/[^"]*"', tag, re.IGNORECASE):
            continue
        url = re.search(r'\burl="([^"]+)"', tag, re.IGNORECASE)
        if url:
            return url.group(1)
    m = re.search(r'<img[^>]*\bsrc="([^"]+)"', block, re.IGNORECASE)
    return m.group(1) if m else None


def _parse_feed_xml(xml: str, feed_name: str) -> list[dict]:
    items: list[dict] = []
    for m in re.finditer(r"<(item|entry)[\s>].*?</\1>", xml, re.IGNORECASE | re.DOTALL):
        block = m.group(0)
        title = _xml_tag_text(block, ["title"])
        link = _xml_link(block)
        if not title or not link:
            continue
        guid = _xml_tag_text(block, ["guid", "id"]) or link
        image_raw = _xml_image(block)
        image = image_raw if image_raw and re.match(r"https?://", image_raw, re.IGNORECASE) else None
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
                "image": image,
            }
        )
    return items


async def _fetch_one_feed(name: str, url: str) -> list[dict]:
    # Vercel's feed 308-redirects to /atom — fetch() in the Next route follows redirects natively.
    async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers={"user-agent": USER_AGENT}) as client:
        resp = await client.get(url)
        resp.raise_for_status()
        return _parse_feed_xml(resp.text[:2_000_000], name)


# Fetching all 12 feeds is the expensive part of every RSS response, and the
# detail path used to redo it twice per click (item scan + related). Memoize
# the merged, sorted list for 30 min, mirroring the TS route's rss: TTL.
_RSS_ALL_CACHE: list[dict] | None = None
_RSS_ALL_CACHED_AT: float = 0.0
_RSS_ALL_TTL_SECONDS = 1800


async def _fetch_rss_all() -> list[dict]:
    global _RSS_ALL_CACHE, _RSS_ALL_CACHED_AT
    now = datetime.now(tz=timezone.utc).timestamp()
    if _RSS_ALL_CACHE is not None and now - _RSS_ALL_CACHED_AT < _RSS_ALL_TTL_SECONDS:
        return _RSS_ALL_CACHE
    results = await asyncio.gather(*[_fetch_one_feed(n, u) for n, u in RSS_FEEDS], return_exceptions=True)
    items: list[dict] = []
    for r in results:
        if isinstance(r, Exception):
            continue
        items.extend(r)
    items.sort(key=lambda x: x["time"], reverse=True)
    if items:
        _RSS_ALL_CACHE = items
        _RSS_ALL_CACHED_AT = now
    return items


async def fetch_rss(query: str = "", page: int = 1, since: str = "all") -> list[dict]:
    items = await _fetch_rss_all()
    if not items:
        raise RuntimeError("RSS feeds unavailable")
    # Cap per feed so prolific feeds (OpenAI) don't crowd out quieter ones (Rust, Python).
    capped: list[dict] = []
    counts: dict[str, int] = {}
    for item in items:
        counts[item["author"]] = counts.get(item["author"], 0) + 1
        if counts[item["author"]] <= 8:
            capped.append(item)
    filtered = [i for i in capped if _matches(query, i["title"], i.get("text"), i["author"])]
    if since != "all":
        cutoff = _since_cutoff(since)
        filtered = [i for i in filtered if i["time"] >= cutoff]
    return filtered[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]


# --- Slice 10: mixed "All sources" timeline (parity with Next route fetchAll) ---
# Each source contributes its first page (HN Top); merged newest-first, deduped by
# namespaced id, pages are windows over the merged pool. One failing source is skipped.


async def fetch_all(query: str = "", page: int = 1, since: str = "all") -> list[dict]:
    hn_coro = (
        search_stories(query, "top", page=1, since=since)
        if query
        else get_top_stories(feed="top", page=1, since=since)
    )
    results = await asyncio.gather(
        hn_coro,
        fetch_lobsters(query, 1, since),
        fetch_devto(query, 1, since),
        fetch_github_releases(query, 1, since),
        fetch_rss(query, 1, since),
        return_exceptions=True,
    )
    labels = ["hn", "lobsters", "devto", "github", "rss"]
    collected: list[dict] = []
    for label, result in zip(labels, results, strict=False):
        if isinstance(result, Exception) or not isinstance(result, list):
            continue
        for raw in result:
            item = dict(raw)
            item.setdefault("source", label)
            collected.append(item)
    if not collected:
        raise RuntimeError("All sources unavailable")
    collected.sort(key=lambda x: x.get("time") or 0, reverse=True)
    seen: set[str] = set()
    deduped: list[dict] = []
    for item in collected:
        key = _namespaced_id(item)
        if key in seen:
            continue
        seen.add(key)
        deduped.append(item)
    return deduped[(page - 1) * PAGE_SIZE : page * PAGE_SIZE]


# --- Slice 5: single-item detail (parity with Next route ?item=) ---


def _namespaced_id(item: dict) -> str:
    raw = item.get("id")
    return raw if isinstance(raw, str) else f"hn:{raw}"


async def fetch_single_item(source: str, uid: str) -> dict | None:
    if source == "all":
        # Mixed-feed cards carry their real source in the uid prefix — detail resolves by that.
        derived = uid.split(":", 1)[0]
        if derived in ("hn", "lobsters", "devto", "github", "rss"):
            return await fetch_single_item(derived, uid)
        return None
    prefix = f"{source}:"
    if not uid.startswith(prefix):
        return None
    rest = uid[len(prefix) :]
    try:
        if source == "hn":
            if not rest.isdigit():
                return None
            async with httpx.AsyncClient(timeout=8.0) as client:
                data = await fetch_story(client, int(rest), asyncio.Semaphore(1))
            if not data or not data.get("title"):
                return None
            item = dict(data)
            if item.get("title"):
                item["title"] = strip_html(item["title"])
            if item.get("text"):
                item["text"] = strip_html(item["text"])
            return item
        if source == "lobsters":
            async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
                data = await _get_json(client, f"https://lobste.rs/s/{quote(rest, safe='')}.json")
            return _map_lobsters_item(data, detail=True) if data.get("title") else None
        if source == "devto":
            if not rest.isdigit():
                return None
            async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
                data = await _get_json(client, f"https://dev.to/api/articles/{rest}")
            return _map_dev_article(data, detail=True) if data.get("title") else None
        if source == "github":
            repo, sep, tag = rest.rpartition("@")
            if not sep or not repo or not tag:
                return None
            # Paginated lists can surface releases past the first 50 — scan up to page 3.
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, headers=_github_headers()) as client:
                for p in (1, 2, 3):
                    releases = await _get_json(
                        client, f"https://api.github.com/repos/{repo}/releases", {"per_page": 50, "page": p}
                    )
                    if not isinstance(releases, list):
                        return None
                    rel = next((r for r in releases if r.get("tag_name") == tag), None)
                    if rel:
                        return _map_github_release(repo, rel, detail=True)
                    if len(releases) < 50:
                        break
            return None
        if source == "rss":
            # A paginated RSS item may live past page 1 — scan the capped list's pages.
            for p in (1, 2, 3):
                try:
                    items = await fetch_rss("", p)
                except Exception:  # noqa: BLE001 — mirror TS .catch(() => [])
                    items = []
                found = next((i for i in items if i["id"] == uid), None)
                if found:
                    return found
                if len(items) < PAGE_SIZE:
                    break
            return None
    except (HTTPError, RuntimeError, TypeError, ValueError):
        return None
    return None


# --- Slice 8: in-app discussion comments on the detail view (HN / Lobsters / DEV.to) ---


def _format_epoch(epoch: int) -> str:
    # Same shape as the NewsItem.published validator ("YYYY-MM-DD HH:MM UTC").
    return datetime.fromtimestamp(epoch, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


async def _fetch_hn_raw(client: httpx.AsyncClient, story_id: int) -> dict | None:
    try:
        resp = await client.get(f"{BASE_URL}/item/{story_id}.json")
        resp.raise_for_status()
        return resp.json()
    except (HTTPError, json.JSONDecodeError, ValueError):
        return None


async def _fetch_hn_comments(root_id: int) -> list[dict]:
    # Algolia's items endpoint returns the full comment tree in ONE request,
    # replacing the old per-comment Firebase fetches (40+ RTTs, IP-paced by
    # Firebase). Flattened here to the same DFS pre-order, caps and plain
    # text the Firebase walk produced. Mirrors the TS implementation.
    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
            data = await _get_json(client, f"https://hn.algolia.com/api/v1/items/{root_id}")
    except Exception:  # noqa: BLE001 — comments are best-effort
        return []
    out: list[dict] = []

    def walk(nodes: list, depth: int) -> None:
        if depth > MAX_COMMENT_DEPTH:
            return
        for node in nodes:
            if len(out) >= MAX_COMMENTS:
                return
            text = _truncate(node.get("text"), 1000)
            if not text or (node.get("type") is not None and node.get("type") != "comment"):
                continue
            author = node.get("author") or "unknown"
            out.append(
                {
                    "id": f"hn:{node.get('id')}",
                    "author": author,
                    "authorUrl": f"https://news.ycombinator.com/user?id={quote(author)}",
                    "published": _format_epoch(_epoch_from_iso(node.get("created_at"))),
                    "text": text,
                    "depth": depth,
                }
            )
            children = node.get("children")
            if isinstance(children, list) and children:
                walk(children, depth + 1)

    walk(data.get("children") or [], 0)
    return out


async def _fetch_lobsters_comments(short_id: str) -> list[dict]:
    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
            data = await _get_json(client, f"https://lobste.rs/s/{quote(short_id, safe='')}.json")
    except Exception:  # noqa: BLE001 — comments are best-effort
        return []
    out: list[dict] = []
    for c in data.get("comments") or []:
        if len(out) >= MAX_COMMENTS:
            break
        if c.get("is_deleted") or c.get("is_moderated"):
            continue
        text = _truncate(c.get("comment_plain") or c.get("comment"), 1000)
        if not text:
            continue
        user = c.get("commenting_user")
        username = user.get("username") if isinstance(user, dict) else (user if isinstance(user, str) else None)
        username = username or "unknown"
        out.append(
            {
                "id": f"lobsters:{c.get('short_id') or len(out)}",
                "author": username,
                "authorUrl": f"https://lobste.rs/~{username}" if username != "unknown" else None,
                "published": _format_epoch(_epoch_from_iso(c.get("created_at"))),
                "text": text,
                "depth": min(c.get("depth") or 0, MAX_COMMENT_DEPTH),
            }
        )
    return out


def _flatten_dev_comments(items: list, depth: int, out: list[dict]) -> None:
    for c in items:
        if len(out) >= MAX_COMMENTS:
            return
        text = _truncate(c.get("body_html") or c.get("body_markdown"), 1000)
        username = (c.get("user") or {}).get("username") or "unknown"
        if text:
            out.append(
                {
                    "id": f"devto:{c.get('id_code') or c.get('id') or len(out)}",
                    "author": username,
                    "authorUrl": f"https://dev.to/{username}",
                    "published": _format_epoch(_epoch_from_iso(c.get("created_at"))),
                    "text": text,
                    "depth": min(depth, MAX_COMMENT_DEPTH),
                }
            )
        children = c.get("children")
        if isinstance(children, list) and children:
            _flatten_dev_comments(children, depth + 1, out)


async def _fetch_dev_comments(article_id: str) -> list[dict]:
    if not article_id.isdigit():
        return []
    try:
        async with httpx.AsyncClient(timeout=8.0, headers={"user-agent": USER_AGENT}) as client:
            data = await _get_json(client, "https://dev.to/api/comments", {"a_id": article_id})
    except Exception:  # noqa: BLE001 — comments are best-effort
        return []
    if not isinstance(data, list):
        return []
    out: list[dict] = []
    _flatten_dev_comments(data, 0, out)
    return out


async def fetch_comments(source: str, uid: str) -> list[dict]:
    """In-app discussion for the detail view. Best-effort: never raises."""
    try:
        prefix = f"{source}:"
        if not uid.startswith(prefix):
            return []
        rest = uid[len(prefix) :]
        if source == "hn":
            return await _fetch_hn_comments(int(rest)) if rest.isdigit() else []
        if source == "lobsters":
            return await _fetch_lobsters_comments(rest)
        if source == "devto":
            return await _fetch_dev_comments(rest)
        return []
    except Exception:  # noqa: BLE001 — detail must still render without comments
        return []


# GitHub page 1 is the expensive related-items source (9 repos); memoize it
# for 30 min so detail clicks reuse the list the user just saw instead of
# refetching every repo. Mirrors the TS route's github:p1 cache reuse.
_GITHUB_PAGE1_CACHE: list[dict] | None = None
_GITHUB_PAGE1_CACHED_AT: float = 0.0
_GITHUB_PAGE1_TTL_SECONDS = 1800


async def _fetch_github_page1() -> list[dict]:
    global _GITHUB_PAGE1_CACHE, _GITHUB_PAGE1_CACHED_AT
    now = datetime.now(tz=timezone.utc).timestamp()
    if _GITHUB_PAGE1_CACHE is not None and now - _GITHUB_PAGE1_CACHED_AT < _GITHUB_PAGE1_TTL_SECONDS:
        return _GITHUB_PAGE1_CACHE
    items = await fetch_github_releases("", 1, "all")
    if items:
        _GITHUB_PAGE1_CACHE = items
        _GITHUB_PAGE1_CACHED_AT = now
    return items


async def fetch_related(source: str, exclude_id: str) -> list[dict]:
    """Same-source top items minus the current one (first 6). Never raises."""
    try:
        if source == "hn":
            items = await get_top_stories(limit=30, feed="top")
        elif source == "lobsters":
            items = await fetch_lobsters("")
        elif source == "devto":
            items = await fetch_devto("")
        elif source == "github":
            items = await _fetch_github_page1()
        elif source == "rss":
            items = await fetch_rss("")
        else:
            return []
    except Exception:  # noqa: BLE001 — related is best-effort, detail must still render
        return []
    return [i for i in items if _namespaced_id(i) != exclude_id][:6]
