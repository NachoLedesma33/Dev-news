"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUp, Bookmark, Check, ChevronDown, ChevronRight, Clock, ExternalLink, Eye, EyeOff, MessageSquare, Share2, Tag, Type, X } from "lucide-react";
import { shareStory } from "@/lib/share";
import { loadStoryQueue, storeStoryQueue } from "@/lib/story-nav";
import { Navbar } from "@/components/navbar";
import { NewsCard } from "@/components/news-card";
import { Button } from "@/components/ui/button";
import { useBookmarks, MAX_TAGS_PER_BOOKMARK } from "@/hooks/use-bookmarks";
import { useReadItems } from "@/hooks/use-read-items";
import { cn, formatNumber, timeAgo } from "@/lib/utils";
import { useLocale } from "@/components/locale-provider";
import { SCORE_UNIT_KEY, SOURCE_LABEL_KEY } from "@/i18n/translations";
import { SOURCE_KEYS, type NewsComment, type NewsItem, type SourceKey } from "@/types/news";

interface DetailResponse {
  item: NewsItem;
  related: NewsItem[];
  comments?: NewsComment[];
}

function parseSource(uid: string): SourceKey | null {
  const prefix = uid.split(":")[0];
  return SOURCE_KEYS.includes(prefix as SourceKey) ? (prefix as SourceKey) : null;
}

// Reading preferences (client-only): text size level 0..3 and optional serif body text.
const READER_PREFS_KEY = "devnews-reader-prefs-v1";
const BODY_SIZE_CLASSES = ["text-sm leading-relaxed", "text-base leading-relaxed", "text-lg leading-relaxed", "text-xl leading-loose"];
const COMMENT_SIZE_CLASSES = ["text-xs leading-relaxed", "text-sm leading-relaxed", "text-base leading-relaxed", "text-lg leading-relaxed"];

interface ReaderPrefs {
  size: number;
  serif: boolean;
}

function loadReaderPrefs(): ReaderPrefs {
  const fallback: ReaderPrefs = { size: 1, serif: false };
  if (typeof window === "undefined") return fallback;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(READER_PREFS_KEY) || "null");
    if (typeof parsed !== "object" || parsed === null) return fallback;
    const { size, serif } = parsed as Partial<ReaderPrefs>;
    return {
      size: typeof size === "number" && Number.isFinite(size) ? Math.min(3, Math.max(0, Math.trunc(size))) : fallback.size,
      serif: serif === true,
    };
  } catch {
    return fallback;
  }
}

export default function ItemPage() {
  const { t, locale } = useLocale();
  const params = useParams();
  const router = useRouter();
  const rawUid = params.uid;
  const uid = decodeURIComponent(Array.isArray(rawUid) ? (rawUid[0] ?? "") : (rawUid ?? ""));
  const source = parseSource(uid);

  const [item, setItem] = useState<NewsItem | null>(null);
  const [related, setRelated] = useState<NewsItem[]>([]);
  const [comments, setComments] = useState<NewsComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [newTag, setNewTag] = useState("");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [search, setSearch] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // List the story was opened from (home / shelf / related), for prev-next nav.
  const [storyQueue] = useState(loadStoryQueue);
  const [readerPrefs, setReaderPrefs] = useState<ReaderPrefs>(loadReaderPrefs);
  const [collapsedComments, setCollapsedComments] = useState<Set<string>>(new Set());

  // Comments arrive as a flat list ordered parents-first: a comment's replies are
  // the following entries with greater depth, until depth drops back to its level.
  const commentDescendants = useMemo(() => {
    const counts = new Map<string, number>();
    comments.forEach((c, i) => {
      let n = 0;
      for (let j = i + 1; j < comments.length; j++) {
        if (comments[j].depth <= c.depth) break;
        n++;
      }
      counts.set(c.id, n);
    });
    return counts;
  }, [comments]);

  const visibleComments = useMemo(() => {
    const out: NewsComment[] = [];
    let hiddenUnderDepth = -1;
    for (const c of comments) {
      if (hiddenUnderDepth >= 0) {
        if (c.depth > hiddenUnderDepth) continue;
        hiddenUnderDepth = -1;
      }
      out.push(c);
      if (collapsedComments.has(c.id)) hiddenUnderDepth = c.depth;
    }
    return out;
  }, [comments, collapsedComments]);

  const hasCollapsibleComments = comments.some((c) => (commentDescendants.get(c.id) ?? 0) > 0);
  const topLevelCollapsibleIds = comments.filter((c) => c.depth === 0 && (commentDescendants.get(c.id) ?? 0) > 0).map((c) => c.id);

  function toggleComment(id: string) {
    setCollapsedComments((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Fresh story (soft nav between stories) starts with every thread expanded.
  useEffect(() => {
    setCollapsedComments(new Set());
  }, [comments]);
  const { bookmarks, bookmarkItems, toggleBookmark, setBookmarkTags } = useBookmarks();
  const { readIds, markRead, toggleRead } = useReadItems();

  useEffect(() => {
    if (!source) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setNotFound(false);

    fetch(`/api/news?source=${source}&item=${encodeURIComponent(uid)}`, { signal: controller.signal })
      .then(async (res) => {
        if (res.status === 404) {
          setNotFound(true);
          setItem(null);
          setComments([]);
          return;
        }
        if (!res.ok) throw new Error(`API error: ${res.status}`);
        const data = (await res.json()) as DetailResponse;
        setItem(data.item);
        setRelated(data.related ?? []);
        setComments(data.comments ?? []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load story");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [uid, source, reloadKey]);

  // Opening a story marks it read; the toggle below can undo it.
  useEffect(() => {
    if (item) markRead(item.id, item);
  }, [item, markRead]);

  useEffect(() => {
    try {
      localStorage.setItem(READER_PREFS_KEY, JSON.stringify(readerPrefs));
    } catch {
      // Storage unavailable — prefs just won't persist.
    }
  }, [readerPrefs]);

  useEffect(() => {
    document.title = item ? `${item.title} · Dev News` : "Dev News";
    return () => {
      document.title = "Dev-News";
    };
  }, [item]);

  // Navbar search on the detail page navigates home with ?q= after a typing pause.
  function onSearchChange(value: string) {
    setSearch(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = value.trim();
    if (!q) return;
    searchTimer.current = setTimeout(() => {
      router.push(`/?q=${encodeURIComponent(q)}`);
    }, 800);
  }

  const queueIndex = storyQueue.findIndex((s) => s.id === uid);
  const prevStory = queueIndex > 0 ? storyQueue[queueIndex - 1] : null;
  const nextStory = queueIndex >= 0 && queueIndex < storyQueue.length - 1 ? storyQueue[queueIndex + 1] : null;
  const prevId = prevStory?.id ?? null;
  const nextId = nextStory?.id ?? null;
  const hasStoryNav = queueIndex >= 0 && storyQueue.length > 1;

  // Arrow keys move between stories of the originating list (pauses while typing).
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === "ArrowLeft" && prevId) {
        e.preventDefault();
        router.push(`/item/${encodeURIComponent(prevId)}`);
      } else if (e.key === "ArrowRight" && nextId) {
        e.preventDefault();
        router.push(`/item/${encodeURIComponent(nextId)}`);
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setReaderPrefs((p) => ({ ...p, size: Math.min(3, p.size + 1) }));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        setReaderPrefs((p) => ({ ...p, size: Math.max(0, p.size - 1) }));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [prevId, nextId, router]);

  const backHref = source && source !== "hn" ? `/?source=${source}` : "/";
  const bookmarked = item ? bookmarks.has(item.id) : false;
  const savedTags = item ? bookmarkItems.find((b) => b.id === item.id)?.tags ?? [] : [];
  const read = item ? readIds.has(item.id) : false;

  return (
    <div>
      <Navbar
        showBookmarks={false}
        onToggleBookmarks={() => router.push("/?bookmarks=1")}
        searchQuery={search}
        onSearchChange={onSearchChange}
        bookmarkCount={bookmarks.size}
      />

      <main className="mx-auto max-w-3xl px-4 py-6">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t("detail.back")}
        </Link>

        {loading ? (
          <div className="mt-6 space-y-4" aria-label={t("detail.loading")}>
            <div className="h-6 w-40 animate-pulse bg-muted" />
            <div className="h-10 w-full animate-pulse bg-muted" />
            <div className="h-4 w-2/3 animate-pulse bg-muted" />
            <div className="aspect-[21/9] w-full animate-pulse bg-muted" />
            <div className="h-4 w-full animate-pulse bg-muted" />
            <div className="h-4 w-5/6 animate-pulse bg-muted" />
            <div className="h-4 w-3/4 animate-pulse bg-muted" />
          </div>
        ) : notFound ? (
          <div className="flex flex-col items-center justify-center gap-2 py-20 text-center text-muted-foreground">
            <p className="text-lg font-medium text-foreground">{t("detail.notFoundTitle")}</p>
            <p className="text-sm">
              {t("detail.notFoundBody", { source: source ? t(SOURCE_LABEL_KEY[source]) : t("detail.notFoundFeed") })}
            </p>
            <Link
              href={backHref}
              className="mt-2 inline-flex h-9 items-center justify-center rounded-md border border-input bg-background px-4 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("detail.browse")}
            </Link>
          </div>
        ) : error || !item ? (
          <div className="flex flex-col items-center justify-center gap-2 py-20 text-center text-muted-foreground">
            <p className="text-lg font-medium text-foreground">{t("detail.errorTitle")}</p>
            <p className="text-sm">{error ?? t("detail.unknownError")}</p>
            <Button variant="outline" className="mt-2" onClick={() => setReloadKey((k) => k + 1)}>
              {t("detail.tryAgain")}
            </Button>
          </div>
        ) : (
          <>
            <article className="mt-4">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span className="inline-flex items-center rounded-full border border-orange-200 bg-orange-100/60 px-2 py-0.5 text-[11px] font-medium text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">
                  {t(SOURCE_LABEL_KEY[item.source ?? source ?? "hn"])}
                </span>
                {read && (
                  <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    <Check className="size-3" aria-hidden="true" />
                    {t("card.read")}
                  </span>
                )}
                {item.points !== 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-orange-600 tabular-nums">
                    <ArrowUp className="size-4" aria-hidden="true" />
                    {formatNumber(item.points, locale)} {t(SCORE_UNIT_KEY[item.scoreLabel ?? "points"] ?? "card.unit.points")}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-4" aria-hidden="true" />
                  {timeAgo(item.published, locale)}
                </span>
                {item.domain && <span>· {item.domain}</span>}
              </div>

              <h1 className="text-2xl font-bold leading-tight text-foreground [overflow-wrap:anywhere] md:text-3xl">
                {item.title}
              </h1>

              <p className="mt-2 text-sm text-muted-foreground">
                {t("detail.byLabel")}{" "}
                {item.authorUrl ? (
                  <a
                    href={item.authorUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-sm hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    {item.author}
                  </a>
                ) : (
                  item.author
                )}
                {item.discussUrl && (
                  <>
                    {" · "}
                    <a
                      href={item.discussUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-sm hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    >
                      <MessageSquare className="size-4" aria-hidden="true" />
                      {t(item.comments === 1 ? "detail.comments.one" : "detail.comments.other", {
                        count: formatNumber(item.comments, locale),
                      })}
                    </a>
                  </>
                )}
              </p>

              {item.image && (
                // eslint-disable-next-line @next/next/no-img-element -- remote covers from DEV.to, fixed aspect box
                <img src={item.image} alt="" className="mt-5 aspect-[21/9] w-full rounded-lg object-cover" />
              )}

              {item.text && (
                <p className={cn("mt-5 whitespace-pre-line text-foreground/90 [overflow-wrap:anywhere]", BODY_SIZE_CLASSES[readerPrefs.size], readerPrefs.serif && "font-serif")}>
                  {item.text}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-2">
                {item.url && (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-md bg-orange-500 px-4 text-sm font-medium text-white hover:bg-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:h-10"
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                    {t("card.openOriginal")}
                  </a>
                )}
                {item.discussUrl && (
                  <a
                    href={item.discussUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-md border px-4 text-sm font-medium hover:border-orange-300 hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 sm:h-10"
                  >
                    <MessageSquare className="size-4" aria-hidden="true" />
                    {t("detail.discussion")}
                  </a>
                )}
                <Button
                  variant="outline"
                  className={cn("h-11 gap-2 sm:h-10", bookmarked && "text-orange-500")}
                  onClick={() => toggleBookmark(item.id, item)}
                  aria-pressed={bookmarked}
                >
                  <Bookmark className={cn("size-4", bookmarked && "fill-current")} aria-hidden="true" />
                  {bookmarked ? t("detail.saved") : t("detail.save")}
                </Button>
                <Button
                  variant="outline"
                  className="h-11 gap-2 sm:h-10"
                  onClick={() => toggleRead(item.id, item)}
                  aria-pressed={read}
                >
                  {read ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
                  {read ? t("detail.markUnread") : t("detail.markRead")}
                </Button>
                <Button
                  variant="outline"
                  className={cn("h-11 gap-2 sm:h-10", copied && "text-orange-500")}
                  aria-label={copied ? t("card.linkCopied") : t("detail.shareStory")}
                  onClick={async () => {
                    const result = await shareStory(item.id, item.title);
                    if (result === "failed") return;
                    setCopied(true);
                    if (copyTimer.current) clearTimeout(copyTimer.current);
                    copyTimer.current = setTimeout(() => setCopied(false), 2000);
                  }}
                >
                  {copied ? <Check className="size-4" aria-hidden="true" /> : <Share2 className="size-4" aria-hidden="true" />}
                  {copied ? t("detail.copied") : t("detail.share")}
                </Button>
                <Button
                  variant="outline"
                  className="h-11 px-3 sm:h-10"
                  aria-label={t("detail.decreaseText")}
                  disabled={readerPrefs.size === 0}
                  onClick={() => setReaderPrefs((p) => ({ ...p, size: Math.max(0, p.size - 1) }))}
                >
                  <span aria-hidden="true" className="text-sm font-semibold">A−</span>
                </Button>
                <Button
                  variant="outline"
                  className="h-11 px-3 sm:h-10"
                  aria-label={t("detail.increaseText")}
                  disabled={readerPrefs.size === 3}
                  onClick={() => setReaderPrefs((p) => ({ ...p, size: Math.min(3, p.size + 1) }))}
                >
                  <span aria-hidden="true" className="text-sm font-semibold">A+</span>
                </Button>
                <Button
                  variant="outline"
                  className={cn("h-11 gap-2 sm:h-10", readerPrefs.serif && "text-orange-500")}
                  aria-pressed={readerPrefs.serif}
                  onClick={() => setReaderPrefs((p) => ({ ...p, serif: !p.serif }))}
                >
                  <Type className="size-4" aria-hidden="true" />
                  {t("detail.serif")}
                </Button>
              </div>

              {bookmarked && (
                <div className="mt-4 border-t pt-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <Tag className="size-4 text-orange-500" aria-hidden="true" />
                    {t("detail.tagsTitle")}
                  </h3>
                  {savedTags.length > 0 && (
                    <ul className="mt-2 flex flex-wrap items-center gap-1.5" aria-label={t("detail.currentTags")}>
                      {savedTags.map((tag) => (
                        <li key={tag} className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 py-1 pl-3 pr-1.5 text-xs font-medium text-orange-700 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-300">
                          {tag}
                          <button
                            type="button"
                            onClick={() => setBookmarkTags(item.id, savedTags.filter((t) => t !== tag))}
                            aria-label={t("detail.removeTag", { tag })}
                            className="inline-flex size-5 items-center justify-center rounded-full hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 dark:hover:bg-orange-900/60"
                          >
                            <X className="size-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form
                    className="mt-3 flex max-w-md gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const tag = newTag.trim();
                      if (!tag) return;
                      setBookmarkTags(item.id, [...savedTags, tag]);
                      setNewTag("");
                    }}
                  >
                    <input
                      id="bookmark-tag-input"
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value)}
                      maxLength={24}
                      placeholder={t("detail.addTagPlaceholder")}
                      aria-label={t("detail.newTag")}
                      className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                    />
                    <Button type="submit" variant="outline" className="h-10 shrink-0" disabled={!newTag.trim() || savedTags.length >= MAX_TAGS_PER_BOOKMARK}>
                      {t("detail.addTag")}
                    </Button>
                  </form>
                  {savedTags.length >= MAX_TAGS_PER_BOOKMARK && (
                    <p className="mt-2 text-xs text-muted-foreground">{t("detail.maxTags", { n: MAX_TAGS_PER_BOOKMARK })}</p>
                  )}
                </div>
              )}
            </article>

            {hasStoryNav && (
              <nav aria-label={t("detail.nav")} className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {prevStory ? (
                  <Link
                    href={`/item/${encodeURIComponent(prevStory.id)}`}
                    className="group min-w-0 border p-3 transition-colors hover:border-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground group-hover:text-orange-600">
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      {t("detail.previous")}
                    </span>
                    <span className="mt-1 block line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{prevStory.title}</span>
                  </Link>
                ) : (
                  <span aria-disabled="true" className="min-w-0 border border-dashed p-3 text-muted-foreground/60">
                    <span className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider">
                      <ArrowLeft className="size-3.5" aria-hidden="true" />
                      {t("detail.previous")}
                    </span>
                    <span className="mt-1 block text-sm">{t("detail.noPrevious")}</span>
                  </span>
                )}
                {nextStory ? (
                  <Link
                    href={`/item/${encodeURIComponent(nextStory.id)}`}
                    className="group min-w-0 border p-3 text-right transition-colors hover:border-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    <span className="flex items-center justify-end gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground group-hover:text-orange-600">
                      {t("detail.next")}
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </span>
                    <span className="mt-1 block line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{nextStory.title}</span>
                  </Link>
                ) : (
                  <span aria-disabled="true" className="min-w-0 border border-dashed p-3 text-right text-muted-foreground/60">
                    <span className="flex items-center justify-end gap-1.5 text-xs font-medium uppercase tracking-wider">
                      {t("detail.next")}
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </span>
                    <span className="mt-1 block text-sm">{t("detail.noNext")}</span>
                  </span>
                )}
              </nav>
            )}

            {comments.length > 0 && (
              <section className="mt-10" aria-label={t("detail.commentsSection")}>
                <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("detail.discussion")}{comments.length >= 40 ? t("detail.firstForty") : ""}
                  </h2>
                  {collapsedComments.size > 0 && (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {t("detail.shownOf", { shown: visibleComments.length, total: comments.length })}
                    </span>
                  )}
                  {hasCollapsibleComments && (
                    <span className="ml-auto flex items-center gap-3">
                      <button
                        type="button"
                        disabled={topLevelCollapsibleIds.every((id) => collapsedComments.has(id))}
                        onClick={() => setCollapsedComments(new Set(topLevelCollapsibleIds))}
                        className="rounded-sm text-xs font-medium text-muted-foreground hover:text-orange-600 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                      >
                        {t("detail.collapseAll")}
                      </button>
                      <button
                        type="button"
                        disabled={collapsedComments.size === 0}
                        onClick={() => setCollapsedComments(new Set())}
                        className="rounded-sm text-xs font-medium text-muted-foreground hover:text-orange-600 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                      >
                        {t("detail.expandAll")}
                      </button>
                    </span>
                  )}
                </div>
                <ul className="space-y-4">
                  {visibleComments.map((c) => {
                    const replies = commentDescendants.get(c.id) ?? 0;
                    const isCollapsed = collapsedComments.has(c.id);
                    return (
                      <li
                        key={c.id}
                        className="border-l border-border pl-4"
                        style={c.depth > 0 ? { marginLeft: c.depth * 16 } : undefined}
                      >
                        <div className="flex items-start gap-1 text-sm">
                          {replies > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleComment(c.id)}
                              aria-expanded={!isCollapsed}
                              aria-label={isCollapsed ? t("detail.expandReplies", { author: c.author }) : t("detail.collapseReplies", { author: c.author })}
                              className="-ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                            >
                              {isCollapsed ? <ChevronRight className="size-4" aria-hidden="true" /> : <ChevronDown className="size-4" aria-hidden="true" />}
                            </button>
                          )}
                          <div className="min-w-0">
                            {c.authorUrl ? (
                              <a
                                href={c.authorUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium rounded-sm text-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                              >
                                {c.author}
                              </a>
                            ) : (
                              <span className="font-medium text-foreground">{c.author}</span>
                            )}
                            <span className="text-muted-foreground"> · {timeAgo(c.published, locale)}</span>
                          </div>
                        </div>
                        <p className={cn("mt-1 whitespace-pre-line text-foreground/90 [overflow-wrap:anywhere]", COMMENT_SIZE_CLASSES[readerPrefs.size], readerPrefs.serif && "font-serif")}>
                          {c.text}
                        </p>
                        {isCollapsed && replies > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleComment(c.id)}
                            className="mt-1 rounded-sm text-xs font-medium text-muted-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                          >
                            {t(replies === 1 ? "detail.showHiddenReplies.one" : "detail.showHiddenReplies.other", { n: replies })}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {related.length > 0 && (
              <section className="mt-10">
                <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("detail.moreFrom", { source: t(SOURCE_LABEL_KEY[item.source ?? source ?? "hn"]) })}
                </h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {related.map((rel) => (
                    <NewsCard
                      key={rel.id}
                      item={rel}
                      bookmarked={bookmarks.has(rel.id)}
                      read={readIds.has(rel.id)}
                      onToggleBookmark={toggleBookmark}
                      onOpenStory={() => storeStoryQueue([item, ...related])}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
