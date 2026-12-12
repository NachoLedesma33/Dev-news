"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { PAGE_SIZE, type FeedKey, type NewsItem, type SinceKey, type SourceKey } from "@/types/news";
import { fetchNews } from "@/services/news-api";
import { mockNews } from "@/lib/mock-data";

interface UseNewsResult {
  items: NewsItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  updatedAt: string | null;
  refetch: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: string | null;
  loadMore: () => void;
}

export function useNews(feed: FeedKey = "top", query = "", enabled = true, source: SourceKey = "hn", since: SinceKey = "all"): UseNewsResult {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const loadMoreSeqRef = useRef(0);

  const refetch = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!enabled) {
      loadMoreSeqRef.current += 1;
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
      setHasMore(false);
      setLoadMoreError(null);
      return;
    }
    let cancelled = false;
    // A fresh context/refresh invalidates any append still in flight.
    loadMoreSeqRef.current += 1;

    async function load() {
      // Keep previous content visible on feed/search/refresh changes — skeleton only on first load.
      if (hasLoadedRef.current) setRefreshing(true);
      else setLoading(true);
      setLoadMoreError(null);
      try {
        const data = await fetchNews(feed, query, source, 1, since);
        if (!cancelled) {
          setItems(data);
          setPage(1);
          setHasMore(data.length >= PAGE_SIZE);
          setError(null);
          setUpdatedAt(new Date().toISOString());
          hasLoadedRef.current = true;
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to fetch");
          // Mock fallback is HN-shaped — only use it for unfiltered HN, never leak it into other sources.
          setItems((prev) => (prev.length ? prev : source === "hn" && since === "all" ? mockNews : []));
          setPage(1);
          setHasMore(false);
          hasLoadedRef.current = true;
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    load();
    return () => { cancelled = true; };
  }, [feed, query, enabled, source, since, reloadKey]);

  const loadMore = useCallback(() => {
    if (!enabled || loading || refreshing || loadingMore || !hasMore) return;
    const seq = (loadMoreSeqRef.current += 1);
    const nextPage = page + 1;
    setLoadingMore(true);
    setLoadMoreError(null);
    void (async () => {
      try {
        const data = await fetchNews(feed, query, source, nextPage, since);
        if (loadMoreSeqRef.current !== seq) return;
        // Feed rankings can shift between pages — never render the same story twice.
        setItems((prev) => {
          const seen = new Set(prev.map((i) => i.id));
          return [...prev, ...data.filter((i) => !seen.has(i.id))];
        });
        setPage(nextPage);
        setHasMore(data.length >= PAGE_SIZE);
      } catch (err) {
        if (loadMoreSeqRef.current !== seq) return;
        // Page is not advanced, so the button retries this same page.
        setLoadMoreError(err instanceof Error ? err.message : "Failed to load more");
      } finally {
        if (loadMoreSeqRef.current === seq) setLoadingMore(false);
      }
    })();
  }, [enabled, feed, hasMore, loading, loadingMore, page, query, refreshing, since, source]);

  return { items, loading, refreshing, error, updatedAt, refetch, hasMore, loadingMore, loadMoreError, loadMore };
}
