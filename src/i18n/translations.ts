/**
 * App copy dictionaries. English is the source of truth: `MessageKey` is
 * derived from it, and the Spanish dictionary is typed as `Record<MessageKey,
 * string>`, so a missing or misspelled key fails the TypeScript build.
 *
 * Keep keys flat and namespaced ("nav.", "footer.", …) — simple to look up and
 * to diff when a phase adds a new surface.
 */

export const LOCALES = ["en", "es"] as const;
export type Locale = (typeof LOCALES)[number];

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "EN",
  es: "ES",
};

/** Full language names for aria-labels and the toggle tooltip. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  es: "Español",
};

const en = {
  "nav.searchPlaceholder": "Search stories…",
  "nav.searchLabel": "Search stories",
  "nav.clearSearch": "Clear search",
  "nav.switchToLight": "Switch to light mode",
  "nav.switchToDark": "Switch to dark mode",
  "nav.showAllStories": "Show all stories",
  "nav.showBookmarked": "Show bookmarked stories",
  "nav.languageToggle": "Change language",
  "footer.tagline":
    "Developer news from Hacker News, Lobsters, DEV.to, GitHub Releases and RSS blogs — read articles and discussions in-app, filter by date, track what you have read, hide stories you don't want to see, spot what's new since your last visit and filter to just those, continue where you left off, tag and organize saved stories, share and export saved stories, navigate with the keyboard (press ? for shortcuts, ⌘K for commands), jump between stories while reading with ← →, resize reading text, and load more as you go.",
  "footer.sources": "Sources:",
  "footer.rssBlogs": "RSS blogs",
  "footer.builtBy": "Built by",
  "footer.rights": "All rights reserved.",
  "time.unknown": "unknown",
} as const;

export type MessageKey = keyof typeof en;

const es: Record<MessageKey, string> = {
  "nav.searchPlaceholder": "Buscar historias…",
  "nav.searchLabel": "Buscar historias",
  "nav.clearSearch": "Limpiar búsqueda",
  "nav.switchToLight": "Cambiar a modo claro",
  "nav.switchToDark": "Cambiar a modo oscuro",
  "nav.showAllStories": "Mostrar todas las historias",
  "nav.showBookmarked": "Mostrar historias guardadas",
  "nav.languageToggle": "Cambiar idioma",
  "footer.tagline":
    "Noticias para desarrolladores de Hacker News, Lobsters, DEV.to, GitHub Releases y blogs RSS: leé artículos y discusiones dentro de la app, filtrá por fecha, seguí lo que ya leíste, ocultá las historias que no querés ver, detectá lo nuevo desde tu última visita y filtrá solo eso, continuá donde quedaste, etiquetá y organizá tus guardadas, compartí y exportá tus guardadas, navegá con el teclado (presioná ? para ver los atajos y ⌘K para los comandos), saltá entre historias mientras leés con ← →, ajustá el tamaño del texto y cargá más a medida que avanzás.",
  "footer.sources": "Fuentes:",
  "footer.rssBlogs": "Blogs RSS",
  "footer.builtBy": "Hecho por",
  "footer.rights": "Todos los derechos reservados.",
  "time.unknown": "desconocido",
};

export const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, es };

export function translate(locale: Locale, key: MessageKey): string {
  return dictionaries[locale][key];
}

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "es";
}
