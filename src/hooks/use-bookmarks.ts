"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import { SOURCE_KEYS, type NewsItem, type SourceKey } from "@/types/news";

// v2 stores full item snapshots: bookmarking by ID alone loses the story
// as soon as it rotates out of the fetched top-30.
const STORAGE_KEY = "devnews-bookmarks-v2";

export const MAX_TAGS_PER_BOOKMARK = 5;
const MAX_TAG_LENGTH = 24;

// Tags are user labels on bookmarked snapshots: normalized lowercase, trimmed,
// deduplicated, capped so storage and the filter UI stay small.
export function normalizeTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of value) {
    if (typeof raw !== "string") continue;
    const tag = raw.trim().toLowerCase().slice(0, MAX_TAG_LENGTH);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= MAX_TAGS_PER_BOOKMARK) break;
  }
  return tags;
}

function validItemSource(value: unknown): SourceKey | null {
  // Snapshots always carry a real per-item source — never the mixed "all".
  return typeof value === "string" && value !== "all" && SOURCE_KEYS.includes(value as SourceKey)
    ? (value as SourceKey)
    : null;
}

function normalizeItem(raw: unknown): NewsItem | null {
  if (typeof raw !== "object" || raw === null) return null;
  const item = raw as NewsItem & { id: string | number };
  if (typeof item.title !== "string" || !item.title.trim()) return null;

  let id: string;
  let source: SourceKey | null;
  // v2 snapshots from Slice 1 stored bare numeric HN ids — namespace them.
  if (typeof item.id === "number") {
    id = `hn:${item.id}`;
    source = validItemSource(item.source) ?? "hn";
  } else if (typeof item.id === "string" && item.id.includes(":")) {
    id = item.id;
    source = validItemSource(item.source) ?? validItemSource(item.id.split(":")[0]);
  } else {
    return null;
  }
  if (!source) return null;

  const finite = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    ...item,
    id,
    source,
    author: typeof item.author === "string" && item.author ? item.author : "unknown",
    authorUrl: typeof item.authorUrl === "string" ? item.authorUrl : null,
    published: typeof item.published === "string" ? item.published : "",
    points: finite(item.points),
    comments: finite(item.comments),
    tags: normalizeTags(item.tags),
    url: typeof item.url === "string" ? item.url : null,
    text: typeof item.text === "string" ? item.text : null,
  };
}

function loadBookmarks(): NewsItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.flatMap((entry) => {
      const item = normalizeItem(entry);
      if (!item || seen.has(item.id)) return [];
      seen.add(item.id);
      return [item];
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

  // Keep other tabs in sync when bookmarks change elsewhere.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEY) setBookmarkItems(loadBookmarks());
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggleBookmark = useCallback((id: string, item?: NewsItem) => {
    setBookmarkItems((prev) => {
      const exists = prev.some((b) => b.id === id);
      let next: NewsItem[];
      if (exists) {
        next = prev.filter((b) => b.id !== id);
      } else if (item) {
        next = [{ ...item, tags: normalizeTags(item.tags) }, ...prev];
      } else {
        return prev;
      }
      saveBookmarks(next);
      return next;
    });
  }, []);

  const setBookmarkTags = useCallback((id: string, tags: string[]) => {
    setBookmarkItems((prev) => {
      if (!prev.some((b) => b.id === id)) return prev;
      const next = prev.map((b) => (b.id === id ? { ...b, tags: normalizeTags(tags) } : b));
      saveBookmarks(next);
      return next;
    });
  }, []);

  const clearBookmarks = useCallback(() => {
    saveBookmarks([]);
    setBookmarkItems([]);
  }, []);

  // Merge an imported snapshot list (exported JSON or legacy bare ids), deduped by id.
  // Returns how many new stories were added.
  const importBookmarks = useCallback(
    (raw: unknown): number => {
      if (!Array.isArray(raw)) return 0;
      const seen = new Set(bookmarkItems.map((b) => b.id));
      const added: NewsItem[] = [];
      for (const entry of raw) {
        const item = normalizeItem(entry);
        if (!item || seen.has(item.id)) continue;
        seen.add(item.id);
        added.push(item);
      }
      if (!added.length) return 0;
      const next = [...added, ...bookmarkItems];
      saveBookmarks(next);
      setBookmarkItems(next);
      return added.length;
    },
    [bookmarkItems]
  );

  const bookmarks = useMemo(() => new Set(bookmarkItems.map((b) => b.id)), [bookmarkItems]);

  return { bookmarks, bookmarkItems, toggleBookmark, setBookmarkTags, clearBookmarks, importBookmarks };
}
