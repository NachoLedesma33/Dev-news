from urllib.parse import urlparse

from fastapi import APIRouter

from hn_app.schemas.news import NewsItem
from hn_app.services.hn_service import get_top_stories


def _domain(url: str | None) -> str | None:
    if not url:
        return None
    host = urlparse(url).hostname or ""
    return host[4:] if host.startswith("www.") else (host or None)

router = APIRouter(prefix="/api", tags=["news"])


@router.get("/news", response_model=list[NewsItem])
async def list_news():
    raw = await get_top_stories(limit=30)
    return [
        NewsItem(
            id=item["id"],
            title=item["title"],
            points=item.get("score", 0),
            author=item.get("by", "unknown"),
            published=item.get("time", 0),
            url=item.get("url"),
            text=item.get("text"),
            comments=item.get("descendants", 0),
            discussUrl=f"https://news.ycombinator.com/item?id={item['id']}",
            domain=_domain(item.get("url")),
        )
        for item in raw
        if item.get("id") and item.get("title")
    ]
