from datetime import datetime, timezone

from pydantic import BaseModel, field_validator


class NewsItem(BaseModel):
    # Namespaced id: hn:<n>, lobsters:<short_id>, devto:<id>, github:<repo>@<tag>, rss:<host>:<hash>
    id: str
    source: str = "hn"
    title: str
    points: int
    scoreLabel: str | None = None
    author: str
    authorUrl: str | None = None
    published: str
    url: str | None = None
    text: str | None = None
    comments: int
    discussUrl: str | None = None
    domain: str | None = None
    image: str | None = None

    @field_validator("published", mode="before")
    @classmethod
    def _convert_timestamp(cls, v: int | float | str) -> str:
        if isinstance(v, (int, float)):
            return datetime.fromtimestamp(v, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        return str(v)
