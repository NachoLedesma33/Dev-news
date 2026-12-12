"use client";

import { Suspense, useState, useMemo, useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCheck, Download, Eye, EyeOff, Keyboard, RefreshCw, Sparkles, Trash2, Upload, X } from "lucide-react";
import { Navbar } from "@/components/navbar";
import { KeyboardShortcutsDialog } from "@/components/keyboard-shortcuts-dialog";
import { CommandPalette, type PaletteItem } from "@/components/command-palette";
import { NewsCard } from "@/components/news-card";
import { EntranceWrapper } from "@/components/entrance-wrapper";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { useReadItems } from "@/hooks/use-read-items";
import { useHiddenItems } from "@/hooks/use-hidden-items";
import { useNews } from "@/hooks/use-news";
import { useDebounce } from "@/hooks/use-debounce";
import { Button } from "@/components/ui/button";
import { cn, formatNumber, timeAgo } from "@/lib/utils";
import { storeStoryQueue } from "@/lib/story-nav";
import { FEED_KEYS, SINCE_KEYS, SINCE_LABELS, SINCE_SECONDS, SOURCE_KEYS, SOURCE_LABELS, type FeedKey, type SinceKey, type SourceKey } from "@/types/news";

const FEEDS: { key: FeedKey; label: string; hero: string }[] = [
  { key: "top", label: "Top", hero: "Top story" },
  { key: "new", label: "New", hero: "Newest story" },
  { key: "best", label: "Best", hero: "Best story" },
  { key: "ask", label: "Ask HN", hero: "Top Ask HN" },
  { key: "show", label: "Show HN", hero: "Top Show HN" },
  { key: "job", label: "Jobs", hero: "Top job posting" },
];

function parseFeed(raw: string | null): FeedKey {
  return FEED_KEYS.includes(raw as FeedKey) ? (raw as FeedKey) : "top";
}

const SOURCES: { key: SourceKey; hero: string }[] = [
  { key: "all", hero: "Latest across all sources" },
  { key: "hn", hero: "" },
  { key: "lobsters", hero: "Hottest on Lobsters" },
  { key: "devto", hero: "Top DEV article" },
  { key: "github", hero: "Latest release" },
  { key: "rss", hero: "Latest post" },
];

function parseSource(raw: string | null): SourceKey {
  return SOURCE_KEYS.includes(raw as SourceKey) ? (raw as SourceKey) : "hn";
}

function parseSince(raw: string | null): SinceKey {
  return SINCE_KEYS.includes(raw as SinceKey) ? (raw as SinceKey) : "all";
}

const BOOKMARK_SORTS = [
  { key: "saved", label: "Recently saved" },
  { key: "newest", label: "Newest published" },
  { key: "oldest", label: "Oldest published" },
  { key: "title", label: "Title A-Z" },
  { key: "discussed", label: "Most discussed" },
] as const;
type BookmarkSortKey = (typeof BOOKMARK_SORTS)[number]["key"];

function parseBookmarkSort(raw: string | null): BookmarkSortKey {
  return BOOKMARK_SORTS.some((s) => s.key === raw) ? (raw as BookmarkSortKey) : "saved";
}

function publishedMs(published: string): number {
  const ms = Date.parse(published.replace(" UTC", "Z"));
  return Number.isNaN(ms) ? 0 : ms;
}

// "New since your last visit": the previous home session's watermark. Stories
// published after it get a New badge; the watermark then advances to now.
const LAST_VISIT_KEY = "devnews-last-visit-v1";

function loadLastVisit(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LAST_VISIT_KEY);
    if (!raw) return null;
    const ms = Number(raw);
    return Number.isFinite(ms) && ms >= 0 ? ms : null;
  } catch {
    return null;
  }
}

function focusStoryLink(id: string) {
  requestAnimationFrame(() => {
    const link = document.querySelector<HTMLAnchorElement>(`main a[href="/item/${encodeURIComponent(id)}"]`);
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: "nearest" });
  });
}

function HomeContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [feed, setFeed] = useState<FeedKey>(() => parseFeed(searchParams.get("feed")));
  const [source, setSource] = useState<SourceKey>(() => parseSource(searchParams.get("source")));
  const [since, setSince] = useState<SinceKey>(() => parseSince(searchParams.get("since")));
  const [showBookmarks, setShowBookmarks] = useState(() => searchParams.get("bookmarks") === "1");
  const [unreadOnly, setUnreadOnly] = useState(() => searchParams.get("unread") === "1");
  const [newOnly, setNewOnly] = useState(() => searchParams.get("new") === "1");
  const [hiddenOnly, setHiddenOnly] = useState(() => searchParams.get("hidden") === "1");
  const [tagFilter, setTagFilter] = useState<string | null>(() => {
    const raw = searchParams.get("tag")?.trim().toLowerCase().slice(0, 24);
    return raw ? raw : null;
  });
  const [bookmarkSort, setBookmarkSort] = useState<BookmarkSortKey>(() => parseBookmarkSort(searchParams.get("bsort")));
  const [confirmClearSaved, setConfirmClearSaved] = useState(false);
  const [libraryMessage, setLibraryMessage] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const [visitWatermark] = useState<number | null>(loadLastVisit);
  const visitWatermarkSavedRef = useRef(false);
  const [searchInput, setSearchInput] = useState(() => searchParams.get("q") ?? "");
  const searchQuery = useDebounce(searchInput, 300);
  const { bookmarks, bookmarkItems, toggleBookmark, clearBookmarks, importBookmarks } = useBookmarks();
  const { readIds, markAllRead, clearRead, toggleRead, continueItems, removeContinueItem, clearContinueItems } = useReadItems();
  const { hiddenIds, toggleHidden } = useHiddenItems();
  // Server (Algolia) does the search for live feeds; bookmarks are filtered locally from snapshots.
  const { items, loading, refreshing, error, updatedAt, refetch, hasMore, loadingMore, loadMoreError, loadMore } = useNews(feed, searchQuery, !showBookmarks, source, since);

  const syncUrl = useCallback((patch: Record<string, string | null | undefined>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (value) params.set(key, value);
      else params.delete(key);
    }
    const qs = params.toString();
    const next = qs ? `${pathname}?${qs}` : pathname;
    if (next === window.location.pathname + window.location.search) return;
    router.replace(next, { scroll: false });
  }, [pathname, router]);

  // Debounced search -> ?q= so searches are shareable / back-button friendly.
  useEffect(() => {
    syncUrl({ q: searchQuery.trim() ? searchQuery.trim() : null });
  }, [searchQuery, syncUrl]);

  // Advance the last-visit watermark once per session (badges keep comparing
  // against the value captured at mount, including later paginated items).
  useEffect(() => {
    if (visitWatermarkSavedRef.current) return;
    visitWatermarkSavedRef.current = true;
    try {
      localStorage.setItem(LAST_VISIT_KEY, String(Date.now()));
    } catch {
      // Storage unavailable — badges just stay off.
    }
  }, []);

  const setBookmarksMode = useCallback((value: boolean) => {
    setShowBookmarks(value);
    if (!value) setTagFilter(null);
    syncUrl({ bookmarks: value ? "1" : null, bsort: value ? undefined : null, tag: value ? undefined : null });
  }, [syncUrl]);

  const onToggleBookmarks = useCallback(() => setBookmarksMode(!showBookmarks), [setBookmarksMode, showBookmarks]);

  const selectSource = useCallback((next: SourceKey) => {
    setSource(next);
    syncUrl({ source: next === "hn" ? null : next, bookmarks: showBookmarks ? null : undefined, bsort: showBookmarks ? null : undefined, tag: showBookmarks ? null : undefined });
    if (showBookmarks) {
      setShowBookmarks(false);
      setTagFilter(null);
    }
  }, [syncUrl, showBookmarks]);

  const selectFeed = useCallback((next: FeedKey) => {
    setFeed(next);
    // Single batched URL patch: consecutive syncUrl calls would each read the pre-navigation location.
    syncUrl({ feed: next === "top" ? null : next, bookmarks: showBookmarks ? null : undefined, bsort: showBookmarks ? null : undefined });
    if (showBookmarks) setShowBookmarks(false);
  }, [syncUrl, showBookmarks]);

  const selectSince = useCallback((next: SinceKey) => {
    setSince(next);
    syncUrl({ since: next === "all" ? null : next });
  }, [syncUrl]);

  const selectUnreadOnly = useCallback((next: boolean) => {
    setUnreadOnly(next);
    syncUrl({ unread: next ? "1" : null });
  }, [syncUrl]);

  const selectNewOnly = useCallback((next: boolean) => {
    setNewOnly(next);
    syncUrl({ new: next ? "1" : null });
  }, [syncUrl]);

  const selectHiddenOnly = useCallback((next: boolean) => {
    setHiddenOnly(next);
    syncUrl({ hidden: next ? "1" : null });
  }, [syncUrl]);

  const selectTag = useCallback((next: string | null) => {
    setTagFilter(next);
    syncUrl({ tag: next });
  }, [syncUrl]);

  const selectBookmarkSort = useCallback((next: BookmarkSortKey) => {
    setBookmarkSort(next);
    syncUrl({ bsort: next === "saved" ? null : next });
  }, [syncUrl]);

  // Leaving bookmarks mode disarms the two-step clear.
  useEffect(() => {
    if (!showBookmarks) setConfirmClearSaved(false);
  }, [showBookmarks]);

  useEffect(() => {
    if (!libraryMessage) return;
    const id = setTimeout(() => setLibraryMessage(null), 5000);
    return () => clearTimeout(id);
  }, [libraryMessage]);

  const exportSaved = useCallback(() => {
    const blob = new Blob([`${JSON.stringify(bookmarkItems, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "devnews-bookmarks.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setLibraryMessage(`Exported ${bookmarkItems.length} saved ${bookmarkItems.length === 1 ? "story" : "stories"}`);
  }, [bookmarkItems]);

  const onImportFile = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const added = importBookmarks(JSON.parse(await file.text()) as unknown);
      setLibraryMessage(added ? `Imported ${added} saved ${added === 1 ? "story" : "stories"}` : "No new stories imported");
    } catch {
      setLibraryMessage("Import failed: not a valid bookmark file");
    }
  }, [importBookmarks]);

  const onClearSaved = useCallback(() => {
    if (!confirmClearSaved) {
      setConfirmClearSaved(true);
      setLibraryMessage("Click again to clear all saved stories");
      return;
    }
    clearBookmarks();
    setConfirmClearSaved(false);
    setLibraryMessage("Saved stories cleared");
  }, [confirmClearSaved, clearBookmarks]);

  // Auto-refresh live feed every 5 min while the tab is visible.
  useEffect(() => {
    const id = setInterval(() => {
      if (!document.hidden) refetch();
    }, 5 * 60_000);
    return () => clearInterval(id);
  }, [refetch]);

  // Infinite scroll: preload the next page shortly before the sentinel enters
  // view. loadMore() itself no-ops while loading or when there is no next page;
  // a failed page stops auto-loading so the manual retry button stays in charge.
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || showBookmarks || loadMoreError) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: "800px 0px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [loadMore, showBookmarks, loadMoreError]);

  // Pool before the client-only unread filter: bookmarks need local search/date
  // filtering, live feeds are already filtered server-side.
  const localPool = useMemo(() => {
    let result = showBookmarks ? bookmarkItems : items;

    if (showBookmarks) {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        result = result.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.author.toLowerCase().includes(q) ||
            (n.domain ?? "").toLowerCase().includes(q) ||
            (n.text ?? "").toLowerCase().includes(q) ||
            (n.tags ?? []).some((t) => t.includes(q))
        );
      }
      if (since !== "all") {
        const cutoff = Date.now() - SINCE_SECONDS[since] * 1000;
        result = result.filter((n) => {
          const ms = Date.parse(n.published.replace(" UTC", "Z"));
          return !Number.isNaN(ms) && ms >= cutoff;
        });
      }
      if (tagFilter) {
        result = result.filter((n) => (n.tags ?? []).includes(tagFilter));
      }
      if (bookmarkSort !== "saved") {
        result = [...result].sort((a, b) => {
          switch (bookmarkSort) {
            case "newest":
              return publishedMs(b.published) - publishedMs(a.published);
            case "oldest":
              return publishedMs(a.published) - publishedMs(b.published);
            case "title":
              return a.title.localeCompare(b.title);
            case "discussed":
              return b.comments - a.comments || publishedMs(b.published) - publishedMs(a.published);
          }
        });
      }
    }

    return result;
  }, [showBookmarks, searchQuery, since, bookmarkSort, tagFilter, bookmarkItems, items]);

  const newIds = useMemo(() => {
    if (visitWatermark === null) return new Set<string>();
    return new Set(localPool.filter((n) => publishedMs(n.published) > visitWatermark).map((n) => n.id));
  }, [localPool, visitWatermark]);
  const filtered = useMemo(() => {
    let result = hiddenOnly
      ? localPool.filter((n) => hiddenIds.has(n.id))
      : localPool.filter((n) => !hiddenIds.has(n.id));
    if (unreadOnly) result = result.filter((n) => !readIds.has(n.id));
    if (newOnly && !showBookmarks) result = result.filter((n) => newIds.has(n.id));
    return result;
  }, [localPool, hiddenOnly, hiddenIds, unreadOnly, readIds, newOnly, showBookmarks, newIds]);
  const unreadInPool = useMemo(() => localPool.filter((n) => !readIds.has(n.id)).length, [localPool, readIds]);
  const hiddenInPool = useMemo(() => localPool.filter((n) => hiddenIds.has(n.id)).length, [localPool, hiddenIds]);
  const caughtUp = unreadOnly && localPool.length > 0 && filtered.length === 0;
  const noNew = newOnly && !showBookmarks && localPool.length > 0 && filtered.length === 0;
  const hiddenEmpty = hiddenOnly && hiddenInPool === 0;
  const allHidden = !hiddenOnly && localPool.length > 0 && filtered.length === 0 && hiddenInPool === localPool.length;
  const bookmarkTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of bookmarkItems) {
      for (const t of b.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [bookmarkItems]);
  const noTagStories = showBookmarks && tagFilter !== null && bookmarkItems.length > 0 && filtered.length === 0;
  const visibleContinueItems = useMemo(
    () => (hiddenOnly ? [] : continueItems.filter((i) => !hiddenIds.has(i.id))),
    [hiddenOnly, continueItems, hiddenIds]
  );
  const allFilteredRead = filtered.length > 0 && filtered.every((n) => readIds.has(n.id));

  // Keyboard navigation over the visible stories (j/k move a real DOM focus to
  // the card link, so Tab order, focus rings and Enter keep working natively).
  useEffect(() => {
    function move(delta: 1 | -1) {
      if (!filtered.length) return;
      const current = selectedId ? filtered.findIndex((n) => n.id === selectedId) : -1;
      const nextIndex =
        current === -1
          ? delta > 0
            ? 0
            : filtered.length - 1
          : Math.min(filtered.length - 1, Math.max(0, current + delta));
      const next = filtered[nextIndex];
      setSelectedId(next.id);
      focusStoryLink(next.id);
    }

    function onKeyDown(e: KeyboardEvent) {
      if (showShortcuts) {
        if (e.key === "Escape" || e.key === "?") {
          e.preventDefault();
          setShowShortcuts(false);
        }
        return;
      }
      if (showPalette) {
        if (e.key === "Escape") {
          e.preventDefault();
          setShowPalette(false);
        }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (typing) return;

      const selected = selectedId ? filtered.find((n) => n.id === selectedId) : undefined;
      switch (e.key) {
        case "j":
        case "ArrowDown":
          e.preventDefault();
          move(1);
          break;
        case "k":
        case "ArrowUp":
          e.preventDefault();
          move(-1);
          break;
        case "Enter": {
          // Native Enter already activates a focused link/button — only handle bare-page Enter.
          const active = document.activeElement;
          if (selected && !(active instanceof HTMLAnchorElement) && !(active instanceof HTMLButtonElement)) {
            e.preventDefault();
            router.push(`/item/${encodeURIComponent(selected.id)}`);
          }
          break;
        }
        case "o":
          if (selected?.url) window.open(selected.url, "_blank", "noopener,noreferrer");
          break;
        case "b":
          if (selected) toggleBookmark(selected.id, selected);
          break;
        case "r":
          if (selected) toggleRead(selected.id, selected);
          break;
        case "h":
          if (selected) {
            toggleHidden(selected.id);
            setSelectedId(null);
          }
          break;
        case "y":
          // Reuse the selected card's own share button so feedback stays in the card.
          document.querySelector<HTMLButtonElement>('[data-selected] button[aria-label^="Share"]')?.click();
          break;
        case "u":
          selectUnreadOnly(!unreadOnly);
          break;
        case "s":
          setBookmarksMode(!showBookmarks);
          break;
        case "/":
          e.preventDefault();
          document.querySelector<HTMLInputElement>('input[name="q"]')?.focus();
          break;
        case "?":
          e.preventDefault();
          setShowShortcuts(true);
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtered, selectedId, showShortcuts, showPalette, unreadOnly, showBookmarks, router, toggleBookmark, toggleRead, toggleHidden, selectUnreadOnly, setBookmarksMode]);

  const stats = useMemo(() => {
    const pool = filtered;
    const totalComments = pool.reduce((sum, n) => sum + n.comments, 0);
    // Points are per-source units — never average them across the mixed "All" timeline.
    const avgPoints = pool.length && source !== "all" ? Math.round(pool.reduce((sum, n) => sum + n.points, 0) / pool.length) : 0;
    const mostDiscussed = pool.reduce<typeof pool[number] | null>(
      (best, n) => (best === null || n.comments > best.comments ? n : best),
      null
    );
    return { totalComments, avgPoints, mostDiscussed };
  }, [filtered, source]);

  const baseCount = showBookmarks ? bookmarkItems.length : items.length;
  const heroLabel = showBookmarks
    ? "Saved story"
    : searchQuery.trim()
      ? "Top result"
      : source === "hn"
        ? (FEEDS.find((f) => f.key === feed)?.hero ?? "Top story")
        : (SOURCES.find((s) => s.key === source)?.hero ?? "Top story");

  const [hero, ...rest] = filtered;

  const paletteItems: PaletteItem[] = [
    ...SOURCES.map(
      (s): PaletteItem => ({
        id: `source:${s.key}`,
        label: SOURCE_LABELS[s.key],
        section: "Source",
        hint: !showBookmarks && source === s.key ? "Current" : undefined,
        run: () => selectSource(s.key),
      })
    ),
    ...(source === "hn" && !showBookmarks
      ? FEEDS.map(
          (f): PaletteItem => ({
            id: `feed:${f.key}`,
            label: f.label,
            section: "HN feed",
            hint: feed === f.key ? "Current" : undefined,
            run: () => selectFeed(f.key),
          })
        )
      : []),
    ...SINCE_KEYS.map(
      (s): PaletteItem => ({
        id: `since:${s}`,
        label: SINCE_LABELS[s],
        section: "Published",
        hint: since === s ? "Current" : undefined,
        run: () => selectSince(s),
      })
    ),
    ...bookmarkTags.map(
      (entry): PaletteItem => {
        const [tag, count] = entry;
        return {
          id: `tag:${tag}`,
          label: tag,
          section: "Saved tags",
          hint: showBookmarks && tagFilter === tag ? "Current" : `${count} saved`,
          run: () => {
            setTagFilter(tag);
            if (!showBookmarks) setShowBookmarks(true);
            syncUrl({ bookmarks: "1", tag });
          },
        };
      }
    ),
    {
      id: "action:saved",
      label: showBookmarks ? "Show all stories" : "Show saved stories",
      section: "Actions",
      hint: bookmarks.size ? `${bookmarks.size} saved` : undefined,
      run: () => setBookmarksMode(!showBookmarks),
    },
    {
      id: "action:unread",
      label: unreadOnly ? "Show read and unread stories" : "Show unread only",
      section: "Actions",
      hint: unreadOnly ? "On" : undefined,
      run: () => selectUnreadOnly(!unreadOnly),
    },
    {
      id: "action:new",
      label: newOnly ? "Show stories of any age" : "Show new only",
      section: "Actions",
      hint: newOnly ? "On" : visitWatermark !== null && newIds.size ? `${newIds.size} new` : undefined,
      disabled: showBookmarks || visitWatermark === null,
      run: () => selectNewOnly(!newOnly),
    },
    {
      id: "action:hidden",
      label: hiddenOnly ? "Show visible stories" : "Show hidden stories",
      section: "Actions",
      hint: hiddenOnly ? "On" : hiddenInPool ? `${hiddenInPool} hidden` : undefined,
      disabled: !hiddenOnly && hiddenInPool === 0,
      run: () => selectHiddenOnly(!hiddenOnly),
    },
    {
      id: "action:hide-selected",
      label: selectedId && hiddenIds.has(selectedId) ? "Unhide selected story" : "Hide selected story",
      section: "Actions",
      hint: "h",
      disabled: !selectedId,
      run: () => {
        if (!selectedId) return;
        toggleHidden(selectedId);
        setSelectedId(null);
      },
    },
    {
      id: "action:refresh",
      label: "Refresh stories",
      section: "Actions",
      disabled: showBookmarks,
      run: () => refetch(),
    },
    {
      id: "action:mark-read",
      label: "Mark shown read",
      section: "Actions",
      disabled: !filtered.length || allFilteredRead,
      run: () => markAllRead(filtered),
    },
    {
      id: "action:top",
      label: "Go to top story",
      section: "Actions",
      disabled: !filtered.length,
      run: () => {
        setSelectedId(filtered[0].id);
        focusStoryLink(filtered[0].id);
      },
    },
    {
      id: "action:shortcuts",
      label: "Keyboard shortcuts",
      section: "Actions",
      hint: "?",
      run: () => setShowShortcuts(true),
    },
  ];

  if (loading) {
    return (
      <div>
        <Navbar
          showBookmarks={showBookmarks}
          onToggleBookmarks={onToggleBookmarks}
          searchQuery={searchInput}
          onSearchChange={setSearchInput}
          bookmarkCount={bookmarks.size}
          onOpenCommandPalette={() => setShowPalette((v) => !v)}
        />
        <main className="mx-auto max-w-6xl px-4 py-6">
          <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-4">
            <div className="lg:col-span-3 h-64 animate-pulse bg-muted" />
            <div className="lg:col-span-1 space-y-4">
              <div className="h-24 animate-pulse bg-muted" />
              <div className="h-24 animate-pulse bg-muted" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        </main>
      </div>
    );
  }

  return (
    <div>
      <Navbar
        showBookmarks={showBookmarks}
        onToggleBookmarks={onToggleBookmarks}
        searchQuery={searchInput}
        onSearchChange={setSearchInput}
        bookmarkCount={bookmarks.size}
        onOpenCommandPalette={() => setShowPalette((v) => !v)}
      />

      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="sr-only">Dev News — stories from Hacker News, Lobsters, DEV.to, GitHub Releases and RSS</h1>
        <p className="sr-only" aria-live="polite">
          {filtered.length} {filtered.length === 1 ? "story" : "stories"} shown
        </p>
        {error && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p>{source === "hn" ? "Live stories unavailable. Showing offline examples." : `This source is unavailable right now (${SOURCE_LABELS[source]}).`}</p>
            <Button variant="outline" size="sm" onClick={refetch} className="ml-auto h-8">
              Retry
            </Button>
          </div>
        )}

        <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="News source">
          {SOURCES.map((s) => {
            const active = !showBookmarks && source === s.key;
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => selectSource(s.key)}
                aria-pressed={active}
                className={cn(
                  "h-10 rounded-full border px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                  active
                    ? "border-orange-600 bg-orange-600 text-white"
                    : "border-border bg-muted/50 hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
                )}
              >
                {SOURCE_LABELS[s.key]}
              </button>
            );
          })}
        </div>

        <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Published since">
          <span className="mr-1 text-xs font-medium text-muted-foreground">Published</span>
          {SINCE_KEYS.map((s) => {
            const active = since === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => selectSince(s)}
                aria-pressed={active}
                className={cn(
                  "h-9 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                  active
                    ? "border-orange-500 bg-orange-500 text-white"
                    : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
                )}
              >
                {SINCE_LABELS[s]}
              </button>
            );
          })}
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => selectNewOnly(!newOnly)}
              aria-pressed={newOnly}
              disabled={visitWatermark === null || showBookmarks}
              title={visitWatermark === null ? "New stories appear from your next visit" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                newOnly
                  ? "border-orange-500 bg-orange-500 text-white"
                  : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
              )}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              New only{localPool.length && !showBookmarks ? ` (${newIds.size})` : ""}
            </button>
            <button
              type="button"
              onClick={() => selectUnreadOnly(!unreadOnly)}
              aria-pressed={unreadOnly}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                unreadOnly
                  ? "border-orange-500 bg-orange-500 text-white"
                  : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
              )}
            >
              {unreadOnly ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}
              Unread only{localPool.length ? ` (${unreadInPool})` : ""}
            </button>
            {(hiddenInPool > 0 || hiddenOnly) && (
              <button
                type="button"
                onClick={() => selectHiddenOnly(!hiddenOnly)}
                aria-pressed={hiddenOnly}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                  hiddenOnly
                    ? "border-orange-500 bg-orange-500 text-white"
                    : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
                )}
              >
                <EyeOff className="size-3.5" aria-hidden="true" />
                Hidden ({hiddenInPool})
              </button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 rounded-full"
              onClick={() => markAllRead(filtered)}
              disabled={!filtered.length || allFilteredRead}
            >
              <CheckCheck className="size-4" aria-hidden="true" />
              Mark shown read
            </Button>
          </div>
        </div>

        {showBookmarks && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Saved stories tools">
            <span className="mr-1 text-xs font-medium text-muted-foreground">Saved</span>
            {BOOKMARK_SORTS.map((s) => {
              const active = bookmarkSort === s.key;
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => selectBookmarkSort(s.key)}
                  aria-pressed={active}
                  className={cn(
                    "h-9 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                    active
                      ? "border-orange-500 bg-orange-500 text-white"
                      : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
                  )}
                >
                  {s.label}
                </button>
              );
            })}
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <Button variant="outline" size="sm" className="h-9 gap-1.5 rounded-full" onClick={exportSaved} disabled={!bookmarkItems.length}>
                <Download className="size-4" aria-hidden="true" />
                Export saved
              </Button>
              <Button variant="outline" size="sm" className="h-9 gap-1.5 rounded-full" onClick={() => importInputRef.current?.click()}>
                <Upload className="size-4" aria-hidden="true" />
                Import saved
              </Button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                aria-label="Import saved stories file"
                onChange={onImportFile}
              />
              <Button
                variant="outline"
                size="sm"
                className={cn("h-9 gap-1.5 rounded-full", confirmClearSaved && "border-red-300 text-red-600 hover:text-red-700 dark:border-red-800")}
                onClick={onClearSaved}
                disabled={!bookmarkItems.length}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {confirmClearSaved ? "Confirm clear saved" : "Clear saved"}
              </Button>
            </div>
            {bookmarkTags.length > 0 && (
              <div className="flex w-full flex-wrap items-center gap-1.5" role="group" aria-label="Saved story tags">
                <span className="mr-1 text-xs font-medium text-muted-foreground">Tags</span>
                <button
                  type="button"
                  onClick={() => selectTag(null)}
                  aria-pressed={tagFilter === null}
                  className={cn(
                    "h-9 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                    tagFilter === null
                      ? "border-orange-500 bg-orange-500 text-white"
                      : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
                  )}
                >
                  All tags ({bookmarkItems.length})
                </button>
                {bookmarkTags.map(([tag, count]) => {
                  const active = tagFilter === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => selectTag(active ? null : tag)}
                      aria-pressed={active}
                      className={cn(
                        "h-9 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                        active
                          ? "border-orange-500 bg-orange-500 text-white"
                          : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
                      )}
                    >
                      {tag} ({count})
                    </button>
                  );
                })}
              </div>
            )}
            {libraryMessage && (
              <p role="status" className="w-full text-xs text-muted-foreground">
                {libraryMessage}
              </p>
            )}
          </div>
        )}

        <div className="mb-6 flex flex-wrap items-center gap-1.5" role="group" aria-label="News feed">
          {source === "hn" && FEEDS.map((f) => {
            const active = !showBookmarks && feed === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => selectFeed(f.key)}
                aria-pressed={active}
                className={cn(
                  "h-10 rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500",
                  active
                    ? "border-orange-500 bg-orange-500 text-white"
                    : "border-border bg-background hover:border-orange-300 hover:text-orange-600 dark:hover:border-orange-700"
                )}
              >
                {f.label}
              </button>
            );
          })}
          <div className="ml-auto flex items-center gap-2">
            {refreshing && (
              <span role="status" className="text-xs text-muted-foreground">Updating…</span>
            )}
            {updatedAt && !showBookmarks && !searchQuery.trim() && (
              <span className="hidden text-xs text-muted-foreground sm:inline">Updated {timeAgo(updatedAt)}</span>
            )}
            <Button
              variant="outline"
              size="sm"
              className="h-10 gap-1.5"
              onClick={refetch}
              disabled={refreshing || showBookmarks}
              aria-label="Refresh stories"
            >
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} aria-hidden="true" />
              Refresh
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-10 gap-1.5"
              onClick={() => setShowShortcuts(true)}
              aria-haspopup="dialog"
              aria-label="Show keyboard shortcuts"
            >
              <Keyboard className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Shortcuts</span>
              <kbd className="hidden rounded border bg-muted px-1 font-mono text-[10px] sm:inline" aria-hidden="true">?</kbd>
            </Button>
          </div>
        </div>

        {filtered.length === 0 ? (
          showBookmarks && bookmarkItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-center text-muted-foreground">
              <p className="text-lg font-medium text-foreground">No bookmarks yet</p>
              <p className="text-sm">Tap the bookmark icon on any story to save it here.</p>
              <Button variant="outline" className="mt-2" onClick={() => setBookmarksMode(false)}>
                Browse stories
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-center text-muted-foreground">
              <p className="text-lg font-medium text-foreground">{noNew ? "No new stories" : caughtUp ? "All caught up" : hiddenEmpty ? "No hidden stories" : allHidden ? "All stories hidden" : noTagStories ? "No stories with this tag" : "No stories found"}</p>
              <p className="text-sm">
                {noNew
                  ? "Nothing here was published since your last visit."
                  : caughtUp
                    ? "Everything shown here is already read."
                    : hiddenEmpty
                      ? "Stories you hide will show up here."
                      : allHidden
                        ? "Everything here is currently hidden."
                        : noTagStories
                          ? <>Nothing saved with the tag &ldquo;{tagFilter}&rdquo; yet.</>
                          : !searchQuery.trim() && since !== "all"
                          ? `Nothing published in ${SINCE_LABELS[since].toLowerCase()}.`
                          : <>Nothing matches{searchQuery ? ` “${searchQuery.trim()}”` : ""}. Try a different search.</>}
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {noTagStories && (
                  <Button variant="outline" onClick={() => selectTag(null)}>
                    Show all tags
                  </Button>
                )}
                {hiddenEmpty && (
                  <Button variant="outline" onClick={() => selectHiddenOnly(false)}>
                    Show visible stories
                  </Button>
                )}
                {allHidden && (
                  <Button variant="outline" onClick={() => selectHiddenOnly(true)}>
                    View hidden stories
                  </Button>
                )}
                {newOnly && !showBookmarks && (
                  <Button variant="outline" onClick={() => selectNewOnly(false)}>
                    Show all stories
                  </Button>
                )}
                {unreadOnly && (
                  <Button variant="outline" onClick={() => selectUnreadOnly(false)}>
                    Show read stories
                  </Button>
                )}
                {caughtUp && (
                  <Button variant="outline" onClick={clearRead}>
                    Reset read history
                  </Button>
                )}
                {since !== "all" && (
                  <Button variant="outline" onClick={() => selectSince("all")}>
                    Clear date filter
                  </Button>
                )}
                {searchQuery && (
                  <Button variant="outline" onClick={() => setSearchInput("")}>
                    Clear search
                  </Button>
                )}
                {showBookmarks && (
                  <Button variant="outline" onClick={() => setBookmarksMode(false)}>
                    Show all stories
                  </Button>
                )}
              </div>
            </div>
          )
        ) : (
          <>
            {!showBookmarks && !unreadOnly && !newOnly && !hiddenOnly && !searchQuery.trim() && visibleContinueItems.length > 0 && (
              <section aria-label="Continue reading" className="mb-8">
                <div className="mb-3 flex items-center gap-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Continue reading</h2>
                  <button
                    type="button"
                    onClick={clearContinueItems}
                    className="rounded-sm text-xs font-medium text-muted-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                  >
                    Clear
                  </button>
                </div>
                <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
                  {visibleContinueItems.map((item) => (
                    <div
                      key={item.id}
                      className="relative w-64 shrink-0 snap-start border bg-card p-3 transition-shadow hover:shadow-md focus-within:ring-2 focus-within:ring-orange-500/70"
                    >
                      <button
                        type="button"
                        onClick={() => removeContinueItem(item.id)}
                        aria-label={`Remove ${item.title} from continue reading`}
                        className="absolute right-1 top-1 z-10 inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:text-orange-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
                      >
                        <X className="size-4" aria-hidden="true" />
                      </button>
                      <Link
                        href={`/item/${encodeURIComponent(item.id)}`}
                        onClick={() => storeStoryQueue(visibleContinueItems)}
                        className="block rounded-sm after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                      >
                        <span className="mb-1 block line-clamp-2 min-h-10 pr-6 text-sm font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">
                          {item.title}
                        </span>
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {SOURCE_LABELS[item.source]} · {timeAgo(item.published)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {hero && (
              <EntranceWrapper as="section" className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-4">
                <div className="lg:col-span-3">
                  <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {heroLabel}
                  </h2>
                  <NewsCard item={hero} variant="hero" bookmarked={bookmarks.has(hero.id)} read={readIds.has(hero.id)} isNew={!showBookmarks && newIds.has(hero.id)} hidden={hiddenIds.has(hero.id)} showTags={showBookmarks} selected={hero.id === selectedId} onToggleBookmark={toggleBookmark} onToggleHidden={toggleHidden} onOpenStory={() => storeStoryQueue(filtered)} />
                </div>
                <aside className="lg:col-span-1 space-y-4">
                  <div className="rounded-none border border-dashed-grid p-4">
                    <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Stories</div>
                    <div className="mt-1 text-2xl font-bold font-heading text-orange-500 tabular-nums">{formatNumber(filtered.length)}</div>
                    <div className="mt-3 h-2 w-full bg-muted overflow-hidden rounded-none">
                      <div className="h-full bg-orange-500 rounded-none" style={{ width: `${baseCount > 0 ? (filtered.length / baseCount) * 100 : 0}%` }} />
                    </div>
                    <div className="mt-1 text-[10px] text-right text-muted-foreground tabular-nums">{formatNumber(filtered.length)} / {formatNumber(baseCount)}</div>
                  </div>
                  <div className="rounded-none border border-dashed-grid p-4">
                    <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">{stats.mostDiscussed && stats.mostDiscussed.comments > 0 ? "Most discussed" : "Latest"}</div>
                    {stats.mostDiscussed ? (
                      <div className="mt-1">
                        <div className="text-2xl font-bold font-heading text-orange-500 tabular-nums">
                          {formatNumber(stats.mostDiscussed.comments)}
                          <span className="ml-1 text-xs font-medium text-muted-foreground">comments</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-foreground [overflow-wrap:anywhere]">{stats.mostDiscussed.title}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">
                          {stats.avgPoints > 0 ? <>avg {formatNumber(stats.avgPoints)} pts · </> : null}{formatNumber(stats.totalComments)} total comments
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1 text-sm text-muted-foreground">—</p>
                    )}
                  </div>
                </aside>
              </EntranceWrapper>
            )}

            <EntranceWrapper as="section">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground font-mono">
                {searchQuery.trim() && !showBookmarks ? "More results" : "More stories"}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((item) => (
                  <NewsCard key={item.id} item={item} bookmarked={bookmarks.has(item.id)} read={readIds.has(item.id)} isNew={!showBookmarks && newIds.has(item.id)} hidden={hiddenIds.has(item.id)} showTags={showBookmarks} selected={item.id === selectedId} onToggleBookmark={toggleBookmark} onToggleHidden={toggleHidden} onOpenStory={() => storeStoryQueue(filtered)} />
                ))}
              </div>
            </EntranceWrapper>

            {!showBookmarks && (hasMore || loadingMore || loadMoreError) && (
              <div className="mt-8 flex flex-col items-center gap-2">
                <div ref={loadMoreSentinelRef} aria-hidden="true" className="h-px w-full" />
                {loadingMore && (
                  <p role="status" className="text-sm text-muted-foreground">
                    Loading more stories…
                  </p>
                )}
                <Button
                  variant="outline"
                  onClick={loadMore}
                  disabled={loadingMore || refreshing}
                  aria-busy={loadingMore}
                >
                  {loadingMore ? "Loading more…" : loadMoreError ? "Retry loading more" : "Load more stories"}
                </Button>
                {loadMoreError && (
                  <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                    Couldn’t load more stories ({loadMoreError}).
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </main>
      <KeyboardShortcutsDialog open={showShortcuts} onClose={() => setShowShortcuts(false)} />
      <CommandPalette open={showPalette} items={paletteItems} onClose={() => setShowPalette(false)} />
    </div>
  );
}

function HomeFallback() {
  return (
    <div aria-hidden="true">
      <div className="h-12 border-b bg-background" />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <div className="h-10 w-72 animate-pulse bg-muted" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
          <div className="h-64 animate-pulse bg-muted lg:col-span-3" />
          <div className="h-64 animate-pulse bg-muted" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-40 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      </main>
    </div>
  );
}

// useSearchParams (URL state) requires a Suspense boundary in Next.js.
export default function Home() {
  return (
    <Suspense fallback={<HomeFallback />}>
      <HomeContent />
    </Suspense>
  );
}
