"use client";

import { useState, useMemo, useCallback } from "react";
import { Navbar } from "@/components/navbar";
import { NewsCard } from "@/components/news-card";
import { EntranceWrapper } from "@/components/entrance-wrapper";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { useNews } from "@/hooks/use-news";
import { useDebounce } from "@/hooks/use-debounce";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/utils";

export default function Home() {
  const { items, loading, error, refetch } = useNews();
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const searchQuery = useDebounce(searchInput, 300);
  const { bookmarks, bookmarkItems, toggleBookmark } = useBookmarks();

  const onToggleBookmarks = useCallback(() => setShowBookmarks((v) => !v), []);

  const filtered = useMemo(() => {
    // Bookmarks come from stored snapshots (survive feed rotation), not the current feed.
    let result = showBookmarks ? bookmarkItems : items;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.author.toLowerCase().includes(q) ||
          (n.domain ?? "").toLowerCase().includes(q) ||
          (n.text ?? "").toLowerCase().includes(q)
      );
    }

    return result;
  }, [showBookmarks, searchQuery, bookmarkItems, items]);

  const stats = useMemo(() => {
    const totalComments = items.reduce((sum, n) => sum + n.comments, 0);
    const avgPoints = items.length ? Math.round(items.reduce((sum, n) => sum + n.points, 0) / items.length) : 0;
    const mostDiscussed = items.reduce<typeof items[number] | null>(
      (best, n) => (best === null || n.comments > best.comments ? n : best),
      null
    );
    return { totalComments, avgPoints, mostDiscussed };
  }, [items]);

  const baseCount = showBookmarks ? bookmarkItems.length : items.length;

  const [hero, ...rest] = filtered;

  if (loading) {
    return (
      <div>
        <Navbar
          showBookmarks={showBookmarks}
          onToggleBookmarks={onToggleBookmarks}
          searchQuery={searchInput}
          onSearchChange={setSearchInput}
          bookmarkCount={bookmarks.size}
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
      />

      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="sr-only">Dev News — Hacker News stories</h1>
        <p className="sr-only" aria-live="polite">
          {filtered.length} {filtered.length === 1 ? "story" : "stories"} shown
        </p>
        {error && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p>Live stories unavailable. Showing offline examples.</p>
            <Button variant="outline" size="sm" onClick={refetch} className="ml-auto h-8">
              Retry
            </Button>
          </div>
        )}

        {filtered.length === 0 ? (
          showBookmarks && bookmarkItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-center text-muted-foreground">
              <p className="text-lg font-medium text-foreground">No bookmarks yet</p>
              <p className="text-sm">Tap the bookmark icon on any story to save it here.</p>
              <Button variant="outline" className="mt-2" onClick={() => setShowBookmarks(false)}>
                Browse stories
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-center text-muted-foreground">
              <p className="text-lg font-medium text-foreground">No stories found</p>
              <p className="text-sm">Nothing matches{searchQuery ? ` “${searchQuery.trim()}”` : ""}. Try a different search.</p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {searchQuery && (
                  <Button variant="outline" onClick={() => setSearchInput("")}>
                    Clear search
                  </Button>
                )}
                {showBookmarks && (
                  <Button variant="outline" onClick={() => setShowBookmarks(false)}>
                    Show all stories
                  </Button>
                )}
              </div>
            </div>
          )
        ) : (
          <>
            {hero && (
              <EntranceWrapper as="section" className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-4">
                <div className="lg:col-span-3">
                  <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Top story
                  </h2>
                  <NewsCard item={hero} variant="hero" bookmarked={bookmarks.has(hero.id)} onToggleBookmark={toggleBookmark} />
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
                    <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Most discussed</div>
                    {stats.mostDiscussed ? (
                      <div className="mt-1">
                        <div className="text-2xl font-bold font-heading text-orange-500 tabular-nums">
                          {formatNumber(stats.mostDiscussed.comments)}
                          <span className="ml-1 text-xs font-medium text-muted-foreground">comments</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-foreground [overflow-wrap:anywhere]">{stats.mostDiscussed.title}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground tabular-nums">
                          avg {formatNumber(stats.avgPoints)} pts · {formatNumber(stats.totalComments)} total comments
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
                More stories
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {rest.map((item) => (
                  <NewsCard key={item.id} item={item} bookmarked={bookmarks.has(item.id)} onToggleBookmark={toggleBookmark} />
                ))}
              </div>
            </EntranceWrapper>
          </>
        )}
      </main>
    </div>
  );
}
