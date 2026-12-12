"use client";

import { useState, useEffect, useCallback } from "react";
import type { NewsItem } from "@/types/news";
import { fetchNews } from "@/services/news-api";
import { mockNews } from "@/lib/mock-data";

interface UseNewsResult {
  items: NewsItem[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useNews(): UseNewsResult {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const refetch = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const data = await fetchNews();
        if (!cancelled) {
          setItems(data);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to fetch");
          setItems(mockNews);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [reloadKey]);

  return { items, loading, error, refetch };
}
