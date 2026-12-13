import asyncio
import time
from urllib.parse import quote, urlparse

from fastapi import APIRouter, Query
from fastapi.responses import JSONResponse

from hn_app.schemas.news import NewsItem
from hn_app.services.hn_service import (
    fetch_all,
    fetch_comments,
    fetch_devto,
    fetch_github_releases,
    fetch_lobsters,
    fetch_related,
    fetch_rss,
    fetch_single_item,
    get_top_stories,
    search_stories,
)


def _domain(url: str | None) -> str | None:
    if not url:
        return None
    host = urlparse(url).hostname or ""
    return host[4:] if host.startswith("www.") else (host or None)


def _to_item(item: dict, source: str) -> NewsItem:
    raw_id = item["id"]
    # Mixed "all" lists carry the real per-item source; scores/labels stay per-source.
    effective_source = (item.get("source") or "hn") if source == "all" else source
    is_hn = effective_source == "hn"
    author = item.get("author") or item.get("by") or "unknown"
    return NewsItem(
        id=raw_id if isinstance(raw_id, str) else f"hn:{raw_id}",
        source=effective_source,
        title=item["title"],
        points=item.get("points", item.get("score", 0)),
        scoreLabel=item.get("scoreLabel") or ("points" if is_hn else None),
        author=author,
        authorUrl=item.get("authorUrl")
        or (f"https://news.ycombinator.com/user?id={quote(author)}" if is_hn else None),
        published=item.get("time", 0),
        url=item.get("url"),
        text=item.get("text"),
        comments=item.get("comments", item.get("descendants", 0)),
        discussUrl=item.get("discussUrl")
        or (f"https://news.ycombinator.com/item?id={raw_id}" if is_hn else None),
        domain=_domain(item.get("url")),
        image=item.get("image"),
    )


_CACHE: dict[str, tuple[float, list[dict]]] = {}

router = APIRouter(prefix="/api", tags=["news"])


# No response_model: this endpoint returns either list[NewsItem] or the
# detail envelope {"item": NewsItem, "related": list[NewsItem]} (?item=).
@router.get("/news")
async def list_news(
    feed: str = Query(default="top", pattern="^(top|new|best|ask|show|job)$"),
    q: str = Query(default=""),
    source: str = Query(default="hn", pattern="^(all|hn|lobsters|devto|github|rss)$"),
    item: str = Query(default=""),
    page: int = Query(default=1),
    since: str = Query(default="all", pattern="^(all|24h|7d|30d)$"),
):
    query = q.strip()
    item_param = item.strip()
    page = page if 1 <= page <= 10 else 1

    # Detail view: ?item=<namespaced uid> -> { item, related } (404 when unresolvable).
    if item_param:
        try:
            # Comments key off the uid alone (source prefix + id), so start that
            # fetch alongside the item instead of serializing item -> comments.
            derived = item_param.split(":", 1)[0] if source == "all" else source
            raw_item, comments_raw = await asyncio.gather(
                fetch_single_item(source, item_param),
                fetch_comments(derived, item_param),
            )
            if not raw_item:
                return JSONResponse(status_code=404, content={"error": "Not found"})
            detail_item = _to_item(raw_item, source)
            related_raw = await fetch_related(detail_item.source, detail_item.id)
            related = [_to_item(r, detail_item.source) for r in related_raw if r.get("id") and r.get("title")]
            comments = [c for c in comments_raw if c.get("id") and c.get("text")]
            return {"item": detail_item, "related": related, "comments": comments}
        except Exception as exc:  # noqa: BLE001 — mirror Next route error envelope
            return JSONResponse(status_code=500, content={"error": str(exc)})
    # GitHub unauthenticated API is rate-limited (60/h/IP) and RSS changes slowly:
    # cache non-HN sources at the router (HN has its own story cache in the service).
    ttls = {"github": 1800, "rss": 1800}
    cache_key = f"{source}:{query.lower()}:p{page}:since-{since}"
    hit = _CACHE.get(cache_key) if source != "hn" else None
    if hit and time.monotonic() - hit[0] < ttls.get(source, 120):
        raw = hit[1]
    else:
        if source == "lobsters":
            raw = await fetch_lobsters(query, page, since)
        elif source == "devto":
            raw = await fetch_devto(query, page, since)
        elif source == "github":
            raw = await fetch_github_releases(query, page, since)
        elif source == "rss":
            raw = await fetch_rss(query, page, since)
        elif source == "all":
            raw = await fetch_all(query, page, since)
        else:
            raw = (
                await search_stories(query, feed, page=page, since=since)
                if query
                else await get_top_stories(feed=feed, page=page, since=since)
            )
        if source != "hn":
            _CACHE[cache_key] = (time.monotonic(), raw)
    return [_to_item(item, source) for item in raw if item.get("id") and item.get("title")]
