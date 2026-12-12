"use client";

import { useState, useCallback, useEffect, useMemo } from "react";
import { SOURCE_KEYS, type NewsItem, type SourceKey } from "@/types/news";

// Read state is client-only (like bookmarks): ids of stories the user opened.
// Stored newest-first and capped so localStorage stays small.
const STORAGE_KEY = "devnews-read-v1";
const MAX_READ_IDS = 500;

// Continue-reading shelf: trimmed snapshots of the most recently opened stories,
// so the shelf survives feed rotation just like bookmark snapshots do.
const CONTINUE_KEY = "devnews-read-items-v1";
const MAX_CONTINUE_ITEMS = 30;

function loadReadIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const ids = parsed.filter((id): id is string => typeof id === "string" && id.includes(":"));
    return [...new Set(ids)].slice(0, MAX_READ_IDS);
  } catch {
    return [];
  }
}

function saveReadIds(ids: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    console.warn("Failed to save read state to localStorage");
  }
}

function validSource(value: unknown): SourceKey | null {
  return typeof value === "string" && value !== "all" && SOURCE_KEYS.includes(value as SourceKey)
    ? (value as SourceKey)
    : null;
}

function trimSnapshot(item: NewsItem): NewsItem {
  return {
    id: item.id,
    source: item.source ?? "hn",
    title: item.title,
    points: typeof item.points === "number" && Number.isFinite(item.points) ? item.points : 0,
    scoreLabel: item.scoreLabel,
    author: item.author || "unknown",
    authorUrl: item.authorUrl ?? null,
    published: item.published ?? "",
    url: item.url ?? null,
    text: item.text ? item.text.slice(0, 500) : null,
    comments: typeof item.comments === "number" && Number.isFinite(item.comments) ? item.comments : 0,
    discussUrl: item.discussUrl,
    domain: item.domain ?? null,
    image: item.image ?? null,
  };
}

function normalizeSnapshot(raw: unknown): NewsItem | null {
  if (typeof raw !== "object" || raw === null) return null;
  const item = raw as NewsItem;
  if (typeof item.id !== "string" || !item.id.includes(":") || typeof item.title !== "string" || !item.title.trim()) {
    return null;
  }
  const source = validSource(item.source) ?? validSource(item.id.split(":")[0]);
  if (!source) return null;
  return trimSnapshot({ ...item, source });
}

function loadContinueItems(): NewsItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CONTINUE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.flatMap((entry) => {
      const item = normalizeSnapshot(entry);
      if (!item || seen.has(item.id)) return [];
      seen.add(item.id);
      return [item];
    }).slice(0, MAX_CONTINUE_ITEMS);
  } catch {
    return [];
  }
}

function saveContinueItems(items: NewsItem[]) {
  try {
    localStorage.setItem(CONTINUE_KEY, JSON.stringify(items));
  } catch {
    console.warn("Failed to save continue-reading state to localStorage");
  }
}

function upsertSnapshot(prev: NewsItem[], snapshot: NewsItem): NewsItem[] {
  return [snapshot, ...prev.filter((i) => i.id !== snapshot.id)].slice(0, MAX_CONTINUE_ITEMS);
}

export function useReadItems() {
  const [readItems, setReadItems] = useState<string[]>(loadReadIds);
  const [continueItems, setContinueItems] = useState<NewsItem[]>(loadContinueItems);

  // Keep other tabs in sync when read state changes elsewhere.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEY) setReadItems(loadReadIds());
      if (e.key === CONTINUE_KEY) setContinueItems(loadContinueItems());
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const markRead = useCallback((id: string, item?: NewsItem) => {
    setReadItems((prev) => {
      if (prev.includes(id)) return prev;
      const next = [id, ...prev].slice(0, MAX_READ_IDS);
      saveReadIds(next);
      return next;
    });
    if (item) {
      setContinueItems((prev) => {
        const next = upsertSnapshot(prev, trimSnapshot(item));
        saveContinueItems(next);
        return next;
      });
    }
  }, []);

  const markUnread = useCallback((id: string) => {
    setReadItems((prev) => {
      if (!prev.includes(id)) return prev;
      const next = prev.filter((readId) => readId !== id);
      saveReadIds(next);
      return next;
    });
    setContinueItems((prev) => {
      if (!prev.some((i) => i.id === id)) return prev;
      const next = prev.filter((i) => i.id !== id);
      saveContinueItems(next);
      return next;
    });
  }, []);

  const toggleRead = useCallback(
    (id: string, item?: NewsItem) => {
      const wasRead = readItems.includes(id);
      setReadItems((prev) => {
        const next = prev.includes(id)
          ? prev.filter((readId) => readId !== id)
          : [id, ...prev].slice(0, MAX_READ_IDS);
        saveReadIds(next);
        return next;
      });
      setContinueItems((prev) => {
        if (wasRead) {
          if (!prev.some((i) => i.id === id)) return prev;
          const next = prev.filter((i) => i.id !== id);
          saveContinueItems(next);
          return next;
        }
        if (!item) return prev;
        const next = upsertSnapshot(prev, trimSnapshot(item));
        saveContinueItems(next);
        return next;
      });
    },
    [readItems]
  );

  const markAllRead = useCallback((items: NewsItem[]) => {
    if (!items.length) return;
    const ids = items.map((i) => i.id);
    setReadItems((prev) => {
      const merged = [...new Set([...ids, ...prev])].slice(0, MAX_READ_IDS);
      if (merged.length === prev.length && merged.every((id, i) => id === prev[i])) return prev;
      saveReadIds(merged);
      return merged;
    });
    setContinueItems((prev) => {
      const fresh = items.map(trimSnapshot);
      const freshIds = new Set(fresh.map((i) => i.id));
      const next = [...fresh, ...prev.filter((i) => !freshIds.has(i.id))].slice(0, MAX_CONTINUE_ITEMS);
      saveContinueItems(next);
      return next;
    });
  }, []);

  const clearRead = useCallback(() => {
    saveReadIds([]);
    setReadItems([]);
    saveContinueItems([]);
    setContinueItems([]);
  }, []);

  // Remove only from the continue-reading shelf; the story stays marked read.
  const removeContinueItem = useCallback((id: string) => {
    setContinueItems((prev) => {
      if (!prev.some((i) => i.id === id)) return prev;
      const next = prev.filter((i) => i.id !== id);
      saveContinueItems(next);
      return next;
    });
  }, []);

  const clearContinueItems = useCallback(() => {
    saveContinueItems([]);
    setContinueItems([]);
  }, []);

  const readIds = useMemo(() => new Set(readItems), [readItems]);

  return { readIds, readItems, continueItems, markRead, markUnread, toggleRead, markAllRead, clearRead, removeContinueItem, clearContinueItems };
}
