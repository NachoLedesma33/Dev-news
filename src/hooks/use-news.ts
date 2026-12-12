"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { FeedKey, NewsItem, SourceKey } from "@/types/news";
import { fetchNews } from "@/services/news-api";
import { mockNews } from "@/lib/mock-data";

interface UseNewsResult {
  items: NewsItem[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  updatedAt: string | null;
  refetch: () => void;
}

export function useNews(feed: FeedKey = "top", query = "", enabled = true, source: SourceKey = "hn"): UseNewsResult {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const hasLoadedRef = useRef(false);

  const refetch = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    let cancelled = false;

    async function load() {
      // Keep previous content visible on feed/search/refresh changes — skeleton only on first load.
      if (hasLoadedRef.current) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await fetchNews(feed, query, source);
        if (!cancelled) {
          setItems(data);
          setError(null);
          setUpdatedAt(new Date().toISOString());
          hasLoadedRef.current = true;
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to fetch");
          // Mock fallback is HN-shaped — only use it for the HN source, never leak it into other sources.
          setItems((prev) => (prev.length ? prev : source === "hn" ? mockNews : []));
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
  }, [feed, query, enabled, source, reloadKey]);

  return { items, loading, refreshing, error, updatedAt, refetch };
}
