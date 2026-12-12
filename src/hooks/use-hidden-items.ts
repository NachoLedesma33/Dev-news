"use client";

import { useState, useCallback, useEffect, useMemo } from "react";

// Hidden stories are client-only (like read state): ids of stories the user
// chose to hide. Stored newest-first and capped so localStorage stays small.
const STORAGE_KEY = "devnews-hidden-v1";
const MAX_HIDDEN_IDS = 500;

function loadHiddenIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const ids = parsed.filter((id): id is string => typeof id === "string" && id.includes(":"));
    return [...new Set(ids)].slice(0, MAX_HIDDEN_IDS);
  } catch {
    return [];
  }
}

function saveHiddenIds(ids: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    console.warn("Failed to save hidden state to localStorage");
  }
}

export function useHiddenItems() {
  const [hiddenItems, setHiddenItems] = useState<string[]>(loadHiddenIds);

  // Keep other tabs in sync when hidden state changes elsewhere.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEY) setHiddenItems(loadHiddenIds());
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggleHidden = useCallback((id: string) => {
    setHiddenItems((prev) => {
      const next = prev.includes(id)
        ? prev.filter((hiddenId) => hiddenId !== id)
        : [id, ...prev].slice(0, MAX_HIDDEN_IDS);
      saveHiddenIds(next);
      return next;
    });
  }, []);

  const clearHidden = useCallback(() => {
    saveHiddenIds([]);
    setHiddenItems([]);
  }, []);

  const hiddenIds = useMemo(() => new Set(hiddenItems), [hiddenItems]);

  return { hiddenIds, hiddenItems, toggleHidden, clearHidden };
}
