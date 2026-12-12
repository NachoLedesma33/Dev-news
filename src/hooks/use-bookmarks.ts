"use client";

import { useState, useCallback, useMemo } from "react";
import type { NewsItem } from "@/types/news";

// v2 stores full item snapshots: bookmarking by ID alone loses the story
// as soon as it rotates out of the fetched top-30.
const STORAGE_KEY = "devnews-bookmarks-v2";

function normalizeItem(raw: unknown): NewsItem | null {
  if (typeof raw !== "object" || raw === null) return null;
  const item = raw as NewsItem & { id: string | number };
  if (typeof item.title !== "string") return null;
  // v2 snapshots from Slice 1 stored bare numeric HN ids — namespace them.
  if (typeof item.id === "number") {
    return { ...item, id: `hn:${item.id}`, source: item.source ?? "hn" };
  }
  if (typeof item.id === "string" && item.source) return item;
  return null;
}

function loadBookmarks(): NewsItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry) => {
      const item = normalizeItem(entry);
      return item ? [item] : [];
    });
  } catch {
    return [];
  }
}

function saveBookmarks(items: NewsItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    console.warn("Failed to save bookmarks to localStorage");
  }
}

export function useBookmarks() {
  const [bookmarkItems, setBookmarkItems] = useState<NewsItem[]>(loadBookmarks);

  const toggleBookmark = useCallback((id: string, item?: NewsItem) => {
    setBookmarkItems((prev) => {
      const exists = prev.some((b) => b.id === id);
      let next: NewsItem[];
      if (exists) {
        next = prev.filter((b) => b.id !== id);
      } else if (item) {
        next = [item, ...prev];
      } else {
        return prev;
      }
      saveBookmarks(next);
      return next;
    });
  }, []);

  const bookmarks = useMemo(() => new Set(bookmarkItems.map((b) => b.id)), [bookmarkItems]);

  return { bookmarks, bookmarkItems, toggleBookmark };
}
