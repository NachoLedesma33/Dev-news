"use client";

import { memo } from "react";
import { Bookmark, Clock, MessageSquare, ArrowUp, ExternalLink } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn, timeAgo, formatNumber } from "@/lib/utils";
import type { NewsItem } from "@/types/news";

type Toggle = (id: number, item?: NewsItem) => void;

function handleBookmark(e: React.MouseEvent, item: NewsItem, toggle: Toggle) {
  e.preventDefault();
  e.stopPropagation();
  toggle(item.id, item);
}

function discussUrlOf(item: NewsItem): string {
  return item.discussUrl ?? `https://news.ycombinator.com/item?id=${item.id}`;
}

interface NewsCardProps {
  item: NewsItem;
  variant?: "compact" | "hero";
  bookmarked: boolean;
  onToggleBookmark: Toggle;
}

const cardFocusRing = "focus-within:ring-2 focus-within:ring-orange-500/70 focus-within:ring-offset-1";

function BookmarkButton({ item, bookmarked, onToggleBookmark, className }: { item: NewsItem; bookmarked: boolean; onToggleBookmark: Toggle; className?: string }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={(e) => handleBookmark(e, item, onToggleBookmark)}
      className={cn("relative z-10 size-11 shrink-0", bookmarked && "text-orange-500", className)}
      aria-label={bookmarked ? "Remove bookmark" : "Add bookmark"}
      aria-pressed={bookmarked}
    >
      <Bookmark className={cn("size-5", bookmarked && "fill-current")} aria-hidden="true" />
    </Button>
  );
}

function CommentsLink({ item, withLabel = false }: { item: NewsItem; withLabel?: boolean }) {
  return (
    <a
      href={discussUrlOf(item)}
      target="_blank"
      rel="noopener noreferrer"
      className="relative z-10 inline-flex items-center gap-1 rounded-sm hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
      aria-label={`${formatNumber(item.comments)} comments on Hacker News`}
    >
      <MessageSquare className="size-4" aria-hidden="true" />
      {formatNumber(item.comments)}
      {withLabel && " comments"}
    </a>
  );
}

function HeroCard({ item, bookmarked, onToggleBookmark }: { item: NewsItem; bookmarked: boolean; onToggleBookmark: Toggle }) {
  return (
    <Card className={cn("relative h-full overflow-hidden border-0 bg-gradient-to-br from-orange-50 to-amber-50 dark:from-orange-950/20 dark:to-amber-950/20 transition-[box-shadow] hover:shadow-md", cardFocusRing)}>
      <CardContent className="min-w-0 p-6 md:p-8">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <ArrowUp className="size-4 text-orange-500" aria-hidden="true" />
          <span className="font-medium text-orange-600 tabular-nums">{formatNumber(item.points)} points</span>
          <span aria-hidden="true">·</span>
          <a
            href={`https://news.ycombinator.com/user?id=${encodeURIComponent(item.author)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="relative z-10 rounded-sm hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
          >
            by {item.author}
          </a>
          {item.domain && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                {item.domain}
                <ExternalLink className="size-3" aria-hidden="true" />
              </span>
            </>
          )}
        </div>
        <h3 className="mb-3 text-xl font-bold leading-tight md:text-2xl text-foreground [overflow-wrap:anywhere]">
          <a
            href={item.url ?? discussUrlOf(item)}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-sm after:absolute after:inset-0 after:content-[''] hover:text-orange-700 dark:hover:text-orange-400"
          >
            {item.title}
          </a>
        </h3>
        {item.text && (
          <p className="mb-4 line-clamp-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{item.text}</p>
        )}
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <CommentsLink item={item} withLabel />
          <span className="inline-flex items-center gap-1">
            <Clock className="size-4" aria-hidden="true" />
            {timeAgo(item.published)}
          </span>
          <BookmarkButton item={item} bookmarked={bookmarked} onToggleBookmark={onToggleBookmark} className="ml-auto -mr-2" />
        </div>
      </CardContent>
    </Card>
  );
}

function CompactCard({ item, bookmarked, onToggleBookmark }: { item: NewsItem; bookmarked: boolean; onToggleBookmark: Toggle }) {
  return (
    <Card className={cn("group relative h-full min-w-0 transition-[box-shadow,border-color] hover:shadow-md hover:border-orange-200 dark:hover:border-orange-800", cardFocusRing)}>
      <CardContent className="flex h-full min-w-0 flex-col p-4">
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 font-medium text-orange-500 tabular-nums">
            <ArrowUp className="size-3.5" aria-hidden="true" />
            {formatNumber(item.points)}
          </span>
          <span className="text-muted-foreground/30" aria-hidden="true">|</span>
          <span className="max-w-full truncate">{item.author}</span>
          <span className="text-muted-foreground/30" aria-hidden="true">|</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="size-3" aria-hidden="true" />
            {timeAgo(item.published)}
          </span>
          <span className="text-muted-foreground/30" aria-hidden="true">|</span>
          <CommentsLink item={item} />
        </div>
        <div className="grow min-w-0">
          <h3 className="mb-1.5 text-base font-semibold leading-snug group-hover:text-orange-600 transition-colors text-foreground [overflow-wrap:anywhere]">
            <a
              href={item.url ?? discussUrlOf(item)}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-sm after:absolute after:inset-0 after:content-['']"
            >
              {item.title}
            </a>
          </h3>
          {item.text && (
            <p className="text-xs text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{item.text}</p>
          )}
        </div>
        <div className="flex min-w-0 items-center justify-between pt-1 -mb-2">
          {item.domain ? (
            <span className="max-w-[65%] truncate text-[11px] text-muted-foreground">{item.domain}</span>
          ) : (
            <span />
          )}
          <BookmarkButton item={item} bookmarked={bookmarked} onToggleBookmark={onToggleBookmark} className="-mr-2" />
        </div>
      </CardContent>
    </Card>
  );
}

const NewsCard = memo(function NewsCard({ item, variant = "compact", bookmarked, onToggleBookmark }: NewsCardProps) {
  return variant === "hero"
    ? <HeroCard item={item} bookmarked={bookmarked} onToggleBookmark={onToggleBookmark} />
    : <CompactCard item={item} bookmarked={bookmarked} onToggleBookmark={onToggleBookmark} />;
});

export { NewsCard };
