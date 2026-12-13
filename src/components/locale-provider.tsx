"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isLocale, translate, type Locale, type MessageKey, type MessageParams } from "@/i18n/translations";

const STORAGE_KEY = "devnews-lang";

/**
 * Locale resolution order: explicit ?lang= in the URL (shareable) →
 * previously chosen language in localStorage → browser preference.
 * Runs client-side only; the first render is "en" so hydration always matches
 * the server HTML, then an effect applies the detected language.
 */
function detectLocale(): Locale {
  if (typeof window === "undefined") return "en";
  try {
    const fromUrl = new URL(window.location.href).searchParams.get("lang");
    if (isLocale(fromUrl)) return fromUrl;
  } catch {}
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch {}
  return navigator.language?.toLowerCase().startsWith("es") ? "es" : "en";
}

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  /** Translate a dictionary key into the active language. */
  t: (key: MessageKey, params?: MessageParams) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  // Apply the stored/detected language after mount (keeps SSR markup stable).
  useEffect(() => {
    const detected = detectLocale();
    setLocaleState((current) => (current === detected ? current : detected));
  }, []);

  // Keep the document language in sync for screen readers and search engines.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Sync across tabs, like the bookmarks/read/hidden stores.
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY && isLocale(event.newValue)) {
        setLocaleState(event.newValue);
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
    // Reflect the choice in the URL so it is shareable and back-button friendly.
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("lang", next);
      window.history.replaceState(null, "", url.toString());
    } catch {}
  }, []);

  const t = useCallback(
    (key: MessageKey, params?: MessageParams) => translate(locale, key, params),
    [locale]
  );

  const value = useMemo<LocaleContextValue>(() => ({ locale, setLocale, t }), [locale, setLocale, t]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const context = useContext(LocaleContext);
  if (!context) throw new Error("useLocale must be used inside <LocaleProvider>");
  return context;
}
