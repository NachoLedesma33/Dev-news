"use client";

import { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bookmark, Clock, MessageSquare, ArrowUp, Check, ExternalLink, Eye, EyeOff, Share2 } from "lucide-react";
import { shareStory } from "@/lib/share";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn, timeAgo, formatNumber } from "@/lib/utils";
import { useLocale } from "@/components/locale-provider";
import { SCORE_UNIT_KEY, SOURCE_LABEL_KEY } from "@/i18n/translations";
import type { NewsItem } from "@/types/news";

type Toggle = (id: string, item?: NewsItem) => void;

function handleBookmark(e: React.MouseEvent, item: NewsItem, toggle: Toggle) {
  e.preventDefault();
  e.stopPropagation();
  toggle(item.id, item);
}

function handleHide(e: React.MouseEvent, id: string, toggle: (id: string) => void) {
  e.preventDefault();
  e.stopPropagation();
  toggle(id);
}

function discussUrlOf(item: NewsItem): string | undefined {
  if (item.discussUrl) return item.discussUrl;
  // Legacy snapshots/mocks may lack discussUrl — HN ids are namespaced `hn:<n>`.
  const numeric = item.id.startsWith("hn:") ? item.id.slice(3) : item.id;
  if (/^\d+$/.test(numeric)) return `https://news.ycombinator.com/item?id=${numeric}`;
  return undefined;
}

function scoreLabelKeyOf(item: NewsItem) {
  return SCORE_UNIT_KEY[item.scoreLabel ?? "points"] ?? "card.unit.points";
}

interface NewsCardProps {
  item: NewsItem;
  variant?: "compact" | "hero";
  bookmarked: boolean;
  read?: boolean;
  isNew?: boolean;
  hidden?: boolean;
  showTags?: boolean;
  selected?: boolean;
  onToggleBookmark: Toggle;
  onToggleHidden?: (id: string) => void;
  /** Fired when the title link is activated, before navigating to the story. */
  onOpenStory?: () => void;
}

const cardFocusRing = "focus-within:ring-2 focus-within:ring-orange-500/70 focus-within:ring-offset-1";

function BookmarkButton({ item, bookmarked, onToggleBookmark, className }: { item: NewsItem; bookmarked: boolean; onToggleBookmark: Toggle; className?: string }) {
  const { t } = useLocale();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={(e) => handleBookmark(e, item, onToggleBookmark)}
      className={cn("relative z-10 size-11 shrink-0", bookmarked && "text-orange-500", className)}
      aria-label={bookmarked ? t("card.removeBookmark") : t("card.addBookmark")}
      aria-pressed={bookmarked}
    >
      <Bookmark className={cn("size-5", bookmarked && "fill-current")} aria-hidden="true" />
    </Button>
  );
}

function HideButton({ item, hidden = false, onToggleHidden, className }: { item: NewsItem; hidden?: boolean; onToggleHidden?: (id: string) => void; className?: string }) {
  const { t } = useLocale();
  if (!onToggleHidden) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={(e) => handleHide(e, item.id, onToggleHidden)}
      className={cn("relative z-10 size-11 shrink-0", hidden && "text-orange-500", className)}
      aria-label={hidden ? t("card.unhide") : t("card.hide")}
      aria-pressed={hidden}
    >
      {hidden ? <Eye className="size-5" aria-hidden="true" /> : <EyeOff className="size-5" aria-hidden="true" />}
    </Button>
  );
}

function ShareButton({ item, className }: { item: NewsItem; className?: string }) {
  const { t } = useLocale();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  async function onShare(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const result = await shareStory(item.id, item.title);
    if (result === "failed") return;
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onShare}
      className={cn("relative z-10 size-11 shrink-0", copied && "text-orange-500", className)}
      aria-label={copied ? t("card.linkCopied") : t("card.share", { title: item.title })}
      title={copied ? t("card.linkCopied") : undefined}
    >
      {copied ? <Check className="size-5" aria-hidden="true" /> : <Share2 className="size-5" aria-hidden="true" />}
    </Button>
  );
}

function CommentsLink({ item, withLabel = false }: { item: NewsItem; withLabel?: boolean }) {
  const { t, locale } = useLocale();
  const discussUrl = discussUrlOf(item);
  if (!discussUrl) return null;
  const count = formatNumber(item.comments, locale);
  return (
    <a
      href={discussUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="relative z-10 inline-flex items-center gap-1 rounded-sm hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
      aria-label={t(item.comments === 1 ? "card.comments.one" : "card.comments.other", {
        count,
        source: t(SOURCE_LABEL_KEY[item.source ?? "hn"]),
      })}
    >
      <MessageSquare className="size-4" aria-hidden="true" />
      {count}
      {withLabel && ` ${t("card.commentsWord")}`}
    </a>
  );
}

function TagChips({ item, showTags = false, className }: { item: NewsItem; showTags?: boolean; className?: string }) {
  const { t } = useLocale();
  if (!showTags || !item.tags?.length) return null;
  const visible = item.tags.slice(0, 3);
  const extra = item.tags.length - visible.length;
  return (
    <ul className={cn("flex flex-wrap items-center gap-1", className)} aria-label={t("card.tags")}>
      {visible.map((tag) => (
        <li key={tag} className="rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-medium text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">
          {tag}
        </li>
      ))}
      {extra > 0 && (
        <li className="text-[11px] font-medium text-muted-foreground">{t("card.more", { n: extra })}</li>
      )}
    </ul>
  );
}

function AuthorByline({ item }: { item: NewsItem }) {
  const { t } = useLocale();
  const byline = t("card.by", { author: item.author });
  if (!item.authorUrl) return <span>{byline}</span>;
  return (
    <a
      href={item.authorUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="relative z-10 rounded-sm hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
    >
      {byline}
    </a>
  );
}

function HeroCard({ item, bookmarked, read = false, isNew = false, hidden = false, showTags = false, selected = false, onToggleBookmark, onToggleHidden, onOpenStory }: { item: NewsItem; bookmarked: boolean; read?: boolean; isNew?: boolean; hidden?: boolean; showTags?: boolean; selected?: boolean; onToggleBookmark: Toggle; onToggleHidden?: (id: string) => void; onOpenStory?: () => void }) {
  const { t, locale } = useLocale();
  return (
    <Card data-selected={selected || undefined} className={cn("relative h-full overflow-hidden border-0 bg-gradient-to-br from-orange-50 to-amber-50 dark:from-orange-950/20 dark:to-amber-950/20 transition-[box-shadow] hover:shadow-md", read && "opacity-75", selected && "ring-2 ring-orange-500 ring-offset-1", cardFocusRing)}>
      <CardContent className="min-w-0 p-6 md:p-8">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-100/60 px-2 py-0.5 text-[11px] font-medium text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">
            {t(SOURCE_LABEL_KEY[item.source ?? "hn"])}
          </span>
          {isNew && (
            <span data-new-badge className="rounded-full bg-orange-500 px-2 py-0.5 text-[11px] font-semibold text-white">
              {t("card.new")}
            </span>
          )}
          {read && (
            <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              <Check className="size-3" aria-hidden="true" />
              {t("card.read")}
            </span>
          )}
          {item.points !== 0 && (
            <>
              <ArrowUp className="size-4 text-orange-500" aria-hidden="true" />
              <span className="font-medium text-orange-600 tabular-nums">{formatNumber(item.points, locale)} {t(scoreLabelKeyOf(item))}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <AuthorByline item={item} />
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
        {item.image && (
          // eslint-disable-next-line @next/next/no-img-element -- remote covers from DEV.to, fixed aspect box
          <img src={item.image} alt="" loading="lazy" className="mb-4 aspect-[21/9] w-full rounded-lg object-cover" />
        )}
        <h3 className={cn("mb-3 text-xl font-bold leading-tight md:text-2xl [overflow-wrap:anywhere]", read ? "text-muted-foreground" : "text-foreground")}>
          <Link
            href={`/item/${encodeURIComponent(item.id)}`}
            onClick={onOpenStory}
            className="rounded-sm after:absolute after:inset-0 after:content-[''] hover:text-orange-700 dark:hover:text-orange-400"
          >
            {item.title}
          </Link>
        </h3>
        {item.text && (
          <p className="mb-4 line-clamp-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{item.text}</p>
        )}
        <TagChips item={item} showTags={showTags} className="mb-3" />
        <div className="flex items-center gap-4 text-sm text-muted-foreground">
          <CommentsLink item={item} withLabel />
          <span className="inline-flex items-center gap-1">
            <Clock className="size-4" aria-hidden="true" />
            {timeAgo(item.published, locale)}
          </span>
          {item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="relative z-10 ml-auto inline-flex size-11 -mr-1 items-center justify-center rounded-full text-muted-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
              aria-label={t("card.openOriginal")}
            >
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          )}
          <HideButton item={item} hidden={hidden} onToggleHidden={onToggleHidden} className={item.url ? "-mr-1" : "ml-auto -mr-1"} />
          <ShareButton item={item} className="-mr-1" />
          <BookmarkButton item={item} bookmarked={bookmarked} onToggleBookmark={onToggleBookmark} className={item.url || onToggleHidden ? "-mr-2" : "ml-auto -mr-2"} />
        </div>
      </CardContent>
    </Card>
  );
}

function CompactCard({ item, bookmarked, read = false, isNew = false, hidden = false, showTags = false, selected = false, onToggleBookmark, onToggleHidden, onOpenStory }: { item: NewsItem; bookmarked: boolean; read?: boolean; isNew?: boolean; hidden?: boolean; showTags?: boolean; selected?: boolean; onToggleBookmark: Toggle; onToggleHidden?: (id: string) => void; onOpenStory?: () => void }) {
  const { t, locale } = useLocale();
  return (
    <Card data-selected={selected || undefined} className={cn("group relative h-full min-w-0 transition-[box-shadow,border-color] hover:shadow-md hover:border-orange-200 dark:hover:border-orange-800", read && "opacity-75 hover:opacity-100", selected && "ring-2 ring-orange-500 ring-offset-1", cardFocusRing)}>
      <CardContent className="flex h-full min-w-0 flex-col p-4">
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {item.points !== 0 && (
            <>
              <span className="inline-flex items-center gap-1 font-medium text-orange-500 tabular-nums" aria-label={`${formatNumber(item.points, locale)} ${t(scoreLabelKeyOf(item))}`}>
                <ArrowUp className="size-3.5" aria-hidden="true" />
                {formatNumber(item.points, locale)}
              </span>
              <span className="text-muted-foreground/30" aria-hidden="true">|</span>
            </>
          )}
          <span className="max-w-full truncate">{item.author}</span>
          <span className="text-muted-foreground/30" aria-hidden="true">|</span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Clock className="size-3" aria-hidden="true" />
            {timeAgo(item.published, locale)}
          </span>
          <span className="text-muted-foreground/30" aria-hidden="true">|</span>
          <CommentsLink item={item} />
          {isNew && (
            <>
              <span className="text-muted-foreground/30" aria-hidden="true">|</span>
              <span data-new-badge className="font-semibold text-orange-600" aria-label={t("card.newSince")}>
                {t("card.new")}
              </span>
            </>
          )}
          {read && (
            <>
              <span className="text-muted-foreground/30" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 font-medium text-muted-foreground" aria-label={t("card.read")}>
                <Check className="size-3.5" aria-hidden="true" />
                {t("card.read")}
              </span>
            </>
          )}
        </div>
        <div className="flex grow items-start gap-3 min-w-0">
          <div className="min-w-0 grow">
            <h3 className={cn("mb-1.5 text-base font-semibold leading-snug group-hover:text-orange-600 transition-colors [overflow-wrap:anywhere]", read ? "text-muted-foreground" : "text-foreground")}>
              <Link
                href={`/item/${encodeURIComponent(item.id)}`}
                onClick={onOpenStory}
                className="rounded-sm after:absolute after:inset-0 after:content-['']"
              >
                {item.title}
              </Link>
            </h3>
            {item.text && (
              <p className="text-xs text-muted-foreground line-clamp-2 [overflow-wrap:anywhere]">{item.text}</p>
            )}
          </div>
          {item.image && (
            // eslint-disable-next-line @next/next/no-img-element -- remote covers from DEV.to, fixed thumb box
            <img src={item.image} alt="" loading="lazy" className="h-16 w-24 shrink-0 rounded-md object-cover" />
          )}
        </div>
        <TagChips item={item} showTags={showTags} className="pt-2" />
        <div className="flex min-w-0 items-center justify-between pt-1 -mb-2">
          <span className="max-w-[55%] truncate text-[11px] text-muted-foreground">
            {t(SOURCE_LABEL_KEY[item.source ?? "hn"])}{item.domain ? ` · ${item.domain}` : ""}
          </span>
          <span className="flex items-center">
            {item.url && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="relative z-10 inline-flex size-11 -ml-2 items-center justify-center rounded-full text-muted-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                aria-label={t("card.openOriginal")}
              >
                <ExternalLink className="size-4" aria-hidden="true" />
              </a>
            )}
            <HideButton item={item} hidden={hidden} onToggleHidden={onToggleHidden} className="-mr-1" />
            <ShareButton item={item} className="-mr-1" />
            <BookmarkButton item={item} bookmarked={bookmarked} onToggleBookmark={onToggleBookmark} className="-mr-2" />
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

const NewsCard = memo(function NewsCard({ item, variant = "compact", bookmarked, read = false, isNew = false, hidden = false, showTags = false, selected = false, onToggleBookmark, onToggleHidden, onOpenStory }: NewsCardProps) {
  return variant === "hero"
    ? <HeroCard item={item} bookmarked={bookmarked} read={read} isNew={isNew} hidden={hidden} showTags={showTags} selected={selected} onToggleBookmark={onToggleBookmark} onToggleHidden={onToggleHidden} onOpenStory={onOpenStory} />
    : <CompactCard item={item} bookmarked={bookmarked} read={read} isNew={isNew} hidden={hidden} showTags={showTags} selected={selected} onToggleBookmark={onToggleBookmark} onToggleHidden={onToggleHidden} onOpenStory={onOpenStory} />;
});

export { NewsCard };
