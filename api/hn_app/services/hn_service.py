import asyncio
import html
import json
import re
import threading
from datetime import datetime, timezone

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
