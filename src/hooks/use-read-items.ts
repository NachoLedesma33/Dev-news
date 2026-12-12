"use client";

import { useState, useCallback, useEffect, useMemo } from "react";

// Read state is client-only (like bookmarks): ids of stories the user opened.
// Stored newest-first and capped so localStorage stays small.
const STORAGE_KEY = "devnews-read-v1";
const MAX_READ_IDS = 500;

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

export function useReadItems() {
  const [readItems, setReadItems] = useState<string[]>(loadReadIds);

  // Keep other tabs in sync when read state changes elsewhere.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEY) setReadItems(loadReadIds());
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const markRead = useCallback((id: string) => {
    setReadItems((prev) => {
      if (prev.includes(id)) return prev;
      const next = [id, ...prev].slice(0, MAX_READ_IDS);
      saveReadIds(next);
      return next;
    });
  }, []);

  const markUnread = useCallback((id: string) => {
    setReadItems((prev) => {
      if (!prev.includes(id)) return prev;
      const next = prev.filter((readId) => readId !== id);
      saveReadIds(next);
      return next;
    });
  }, []);

  const toggleRead = useCallback((id: string) => {
    setReadItems((prev) => {
      const next = prev.includes(id)
        ? prev.filter((readId) => readId !== id)
        : [id, ...prev].slice(0, MAX_READ_IDS);
      saveReadIds(next);
      return next;
    });
  }, []);

  const markAllRead = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setReadItems((prev) => {
      const merged = [...new Set([...ids, ...prev])].slice(0, MAX_READ_IDS);
      if (merged.length === prev.length && merged.every((id, i) => id === prev[i])) return prev;
      saveReadIds(merged);
      return merged;
    });
  }, []);

  const clearRead = useCallback(() => {
    saveReadIds([]);
    setReadItems([]);
  }, []);

  const readIds = useMemo(() => new Set(readItems), [readItems]);

  return { readIds, readItems, markRead, markUnread, toggleRead, markAllRead, clearRead };
}
