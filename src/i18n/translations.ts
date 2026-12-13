/**
 * App copy dictionaries. English is the source of truth: `MessageKey` is
 * derived from it, and the Spanish dictionary is typed as `Record<MessageKey,
 * string>`, so a missing or misspelled key fails the TypeScript build.
 *
 * Keep keys flat and namespaced ("nav.", "home.", …) — simple to look up and to
 * diff when a phase adds a new surface. Copy may interpolate values written as
 * {name}; the Spanish side must keep the same placeholders.
 */

import type { FeedKey, SinceKey, SourceKey } from "@/types/news";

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
  // Navbar
  "nav.searchPlaceholder": "Search stories…",
  "nav.searchLabel": "Search stories",
  "nav.clearSearch": "Clear search",
  "nav.switchToLight": "Switch to light mode",
  "nav.switchToDark": "Switch to dark mode",
  "nav.showAllStories": "Show all stories",
  "nav.showBookmarked": "Show bookmarked stories",
  "nav.languageToggle": "Change language",

  // Footer
  "footer.tagline":
    "Developer news from Hacker News, Lobsters, DEV.to, GitHub Releases and RSS blogs — read articles and discussions in-app, filter by date, track what you have read, hide stories you don't want to see, spot what's new since your last visit and filter to just those, continue where you left off, tag and organize saved stories, share and export saved stories, navigate with the keyboard (press ? for shortcuts, ⌘K for commands), jump between stories while reading with ← →, resize reading text, and load more as you go.",
  "footer.sources": "Sources:",
  "footer.rssBlogs": "RSS blogs",
  "footer.builtBy": "Built by",
  "footer.rights": "All rights reserved.",

  // Shared bits
  "time.unknown": "unknown",
  "source.all": "All sources",
  "source.hn": "Hacker News",
  "source.lobsters": "Lobsters",
  "source.devto": "DEV.to",
  "source.github": "GitHub Releases",
  "source.rss": "RSS",
  "since.all": "All time",
  "since.24h": "Last 24 hours",
  "since.7d": "Last 7 days",
  "since.30d": "Last 30 days",
  "feed.top": "Top",
  "feed.new": "New",
  "feed.best": "Best",
  "feed.ask": "Ask HN",
  "feed.show": "Show HN",
  "feed.job": "Jobs",
  "feedHero.top": "Top story",
  "feedHero.new": "Newest story",
  "feedHero.best": "Best story",
  "feedHero.ask": "Top Ask HN",
  "feedHero.show": "Top Show HN",
  "feedHero.job": "Top job posting",
  "sourceHero.all": "Latest across all sources",
  "sourceHero.lobsters": "Hottest on Lobsters",
  "sourceHero.devto": "Top DEV article",
  "sourceHero.github": "Latest release",
  "sourceHero.rss": "Latest post",

  // Home
  "home.titleSr": "Dev News — stories from Hacker News, Lobsters, DEV.to, GitHub Releases and RSS",
  "home.storiesShown.one": "{count} story shown",
  "home.storiesShown.other": "{count} stories shown",
  "home.errorOffline": "Live stories unavailable. Showing offline examples.",
  "home.errorSourceUnavailable": "This source is unavailable right now",
  "home.retry": "Retry",
  "home.sourceGroup": "News source",
  "home.sinceGroup": "Published since",
  "home.published": "Published",
  "home.newOnlyTitle": "New stories appear from your next visit",
  "home.newOnly": "New only",
  "home.unreadOnly": "Unread only",
  "home.hidden": "Hidden",
  "home.markShownRead": "Mark shown read",
  "home.savedGroup": "Saved stories tools",
  "home.saved": "Saved",
  "home.exportSaved": "Export saved",
  "home.importSaved": "Import saved",
  "home.importLabel": "Import saved stories file",
  "home.clearSaved": "Clear saved",
  "home.confirmClearSaved": "Confirm clear saved",
  "home.tags": "Tags",
  "home.allTags": "All tags",
  "home.sort.saved": "Recently saved",
  "home.sort.newest": "Newest published",
  "home.sort.oldest": "Oldest published",
  "home.sort.title": "Title A-Z",
  "home.sort.discussed": "Most discussed",
  "home.feedGroup": "News feed",
  "home.updating": "Updating…",
  "home.updated": "Updated {time}",
  "home.refresh": "Refresh",
  "home.refreshLabel": "Refresh stories",
  "home.shortcuts": "Shortcuts",
  "home.shortcutsLabel": "Show keyboard shortcuts",
  "home.savedStory": "Saved story",
  "home.topResult": "Top result",
  "home.emptyBookmarksTitle": "No bookmarks yet",
  "home.emptyBookmarksBody": "Tap the bookmark icon on any story to save it here.",
  "home.browseStories": "Browse stories",
  "home.emptyNoNewTitle": "No new stories",
  "home.emptyNoNewBody": "Nothing here was published since your last visit.",
  "home.emptyCaughtUpTitle": "All caught up",
  "home.emptyCaughtUpBody": "Everything shown here is already read.",
  "home.emptyNoHiddenTitle": "No hidden stories",
  "home.emptyNoHiddenBody": "Stories you hide will show up here.",
  "home.emptyAllHiddenTitle": "All stories hidden",
  "home.emptyAllHiddenBody": "Everything here is currently hidden.",
  "home.emptyNoTagTitle": "No stories with this tag",
  "home.emptyNoTagBody": "Nothing saved with the tag “{tag}” yet.",
  "home.emptySinceBody": "Nothing published in {since}.",
  "home.emptySearchTitle": "No stories found",
  "home.emptySearchBody": "Nothing matches “{query}”. Try a different search.",
  "home.emptySearchBodyNoQuery": "Nothing matches. Try a different search.",
  "home.showAllTags": "Show all tags",
  "home.showVisible": "Show visible stories",
  "home.viewHidden": "View hidden stories",
  "home.showAll": "Show all stories",
  "home.showRead": "Show read stories",
  "home.resetRead": "Reset read history",
  "home.clearDate": "Clear date filter",
  "home.clearSearch": "Clear search",
  "home.continueTitle": "Continue reading",
  "home.clear": "Clear",
  "home.removeContinue": "Remove from continue reading",
  "home.stories": "Stories",
  "home.mostDiscussed": "Most discussed",
  "home.latest": "Latest",
  "home.commentsWord": "comments",
  "home.avg": "avg {n} pts",
  "home.totalComments": "{n} total comments",
  "home.moreResults": "More results",
  "home.moreStories": "More stories",
  "home.loadingMoreStatus": "Loading more stories…",
  "home.loadingMore": "Loading more…",
  "home.retryLoadMore": "Retry loading more",
  "home.loadMore": "Load more stories",
  "home.loadMoreFailed": "Couldn't load more stories ({error}).",

  // Saved-stories library feedback
  "library.exported.one": "Exported {n} saved story",
  "library.exported.other": "Exported {n} saved stories",
  "library.imported.one": "Imported {n} saved story",
  "library.imported.other": "Imported {n} saved stories",
  "library.nothingImported": "No new stories imported",
  "library.importFailed": "Import failed: not a valid bookmark file",
  "library.confirmClear": "Click again to clear all saved stories",
  "library.cleared": "Saved stories cleared",

  // Command palette
  "palette.section.source": "Source",
  "palette.section.hnFeed": "HN feed",
  "palette.section.published": "Published",
  "palette.section.savedTags": "Saved tags",
  "palette.section.actions": "Actions",
  "palette.current": "Current",
  "palette.on": "On",
  "palette.savedCount": "{n} saved",
  "palette.newCount": "{n} new",
  "palette.hiddenCount": "{n} hidden",
  "palette.showAll": "Show all stories",
  "palette.showSaved": "Show saved stories",
  "palette.showReadAndUnread": "Show read and unread stories",
  "palette.showUnreadOnly": "Show unread only",
  "palette.showAnyAge": "Show stories of any age",
  "palette.showNewOnly": "Show new only",
  "palette.showVisible": "Show visible stories",
  "palette.showHidden": "Show hidden stories",
  "palette.hideSelected": "Hide selected story",
  "palette.unhideSelected": "Unhide selected story",
  "palette.refresh": "Refresh stories",
  "palette.markRead": "Mark shown read",
  "palette.goTop": "Go to top story",
  "palette.shortcuts": "Keyboard shortcuts",

  // Story cards
  "card.addBookmark": "Add bookmark",
  "card.removeBookmark": "Remove bookmark",
  "card.hide": "Hide story",
  "card.unhide": "Unhide story",
  "card.linkCopied": "Link copied",
  "card.share": "Share {title}",
  "card.comments.one": "{count} comment on {source}",
  "card.comments.other": "{count} comments on {source}",
  "card.commentsWord": "comments",
  "card.tags": "Tags",
  "card.more": "+{n} more",
  "card.by": "by {author}",
  "card.new": "New",
  "card.newSince": "New since your last visit",
  "card.read": "Read",
  "card.openOriginal": "Open original article",
  "card.unit.points": "points",
  "card.unit.score": "score",
  "card.unit.reactions": "reactions",
} as const;

export type MessageKey = keyof typeof en;

const es: Record<MessageKey, string> = {
  // Navbar
  "nav.searchPlaceholder": "Buscar historias…",
  "nav.searchLabel": "Buscar historias",
  "nav.clearSearch": "Limpiar búsqueda",
  "nav.switchToLight": "Cambiar a modo claro",
  "nav.switchToDark": "Cambiar a modo oscuro",
  "nav.showAllStories": "Mostrar todas las historias",
  "nav.showBookmarked": "Mostrar historias guardadas",
  "nav.languageToggle": "Cambiar idioma",

  // Footer
  "footer.tagline":
    "Noticias para desarrolladores de Hacker News, Lobsters, DEV.to, GitHub Releases y blogs RSS: leer artículos y discusiones dentro de la app, filtrar por fecha, seguir lo que ya se leyó, ocultar las historias que no se quieren ver, detectar lo nuevo desde la última visita y filtrar solo eso, continuar donde se quedó, etiquetar y organizar las guardadas, compartir y exportar las guardadas, navegar con el teclado (presionar ? para ver los atajos y ⌘K para los comandos), saltar entre historias mientras se lee con ← →, ajustar el tamaño del texto y cargar más a medida que se avanza.",
  "footer.sources": "Fuentes:",
  "footer.rssBlogs": "Blogs RSS",
  "footer.builtBy": "Hecho por",
  "footer.rights": "Todos los derechos reservados.",

  // Shared bits
  "time.unknown": "desconocido",
  "source.all": "Todas las fuentes",
  "source.hn": "Hacker News",
  "source.lobsters": "Lobsters",
  "source.devto": "DEV.to",
  "source.github": "Releases de GitHub",
  "source.rss": "RSS",
  "since.all": "Todo el tiempo",
  "since.24h": "Últimas 24 h",
  "since.7d": "Últimos 7 días",
  "since.30d": "Últimos 30 días",
  "feed.top": "Top",
  "feed.new": "Nuevas",
  "feed.best": "Mejores",
  "feed.ask": "Ask HN",
  "feed.show": "Show HN",
  "feed.job": "Empleos",
  "feedHero.top": "Historia top",
  "feedHero.new": "Lo más nuevo",
  "feedHero.best": "Mejor historia",
  "feedHero.ask": "Ask HN destacado",
  "feedHero.show": "Show HN destacado",
  "feedHero.job": "Empleo destacado",
  "sourceHero.all": "Lo último de todas las fuentes",
  "sourceHero.lobsters": "Lo más caliente en Lobsters",
  "sourceHero.devto": "Artículo top de DEV",
  "sourceHero.github": "Último release",
  "sourceHero.rss": "Último post",

  // Home
  "home.titleSr": "Dev News — historias de Hacker News, Lobsters, DEV.to, GitHub Releases y RSS",
  "home.storiesShown.one": "{count} historia mostrada",
  "home.storiesShown.other": "{count} historias mostradas",
  "home.errorOffline": "Historias en vivo no disponibles. Mostrando ejemplos offline.",
  "home.errorSourceUnavailable": "Esta fuente no está disponible en este momento",
  "home.retry": "Reintentar",
  "home.sourceGroup": "Fuente de noticias",
  "home.sinceGroup": "Publicado desde",
  "home.published": "Publicado",
  "home.newOnlyTitle": "Las historias nuevas aparecen desde la próxima visita",
  "home.newOnly": "Solo nuevas",
  "home.unreadOnly": "Solo no leídas",
  "home.hidden": "Ocultas",
  "home.markShownRead": "Marcar como leídas",
  "home.savedGroup": "Herramientas de guardadas",
  "home.saved": "Guardadas",
  "home.exportSaved": "Exportar guardadas",
  "home.importSaved": "Importar guardadas",
  "home.importLabel": "Importar archivo de historias guardadas",
  "home.clearSaved": "Borrar guardadas",
  "home.confirmClearSaved": "Confirmar borrado",
  "home.tags": "Etiquetas",
  "home.allTags": "Todas las etiquetas",
  "home.sort.saved": "Guardadas recientemente",
  "home.sort.newest": "Más recientes",
  "home.sort.oldest": "Más antiguas",
  "home.sort.title": "Título A-Z",
  "home.sort.discussed": "Más comentadas",
  "home.feedGroup": "Feed de noticias",
  "home.updating": "Actualizando…",
  "home.updated": "Actualizado {time}",
  "home.refresh": "Actualizar",
  "home.refreshLabel": "Actualizar historias",
  "home.shortcuts": "Atajos",
  "home.shortcutsLabel": "Ver atajos de teclado",
  "home.savedStory": "Historia guardada",
  "home.topResult": "Mejor resultado",
  "home.emptyBookmarksTitle": "Todavía no hay guardadas",
  "home.emptyBookmarksBody": "Tocar el ícono de marcador en cualquier historia para guardarla acá.",
  "home.browseStories": "Ver historias",
  "home.emptyNoNewTitle": "No hay historias nuevas",
  "home.emptyNoNewBody": "No se publicó nada desde la última visita.",
  "home.emptyCaughtUpTitle": "Todo al día",
  "home.emptyCaughtUpBody": "Todo lo que se muestra acá ya se leyó.",
  "home.emptyNoHiddenTitle": "No hay historias ocultas",
  "home.emptyNoHiddenBody": "Las historias que se oculten van a aparecer acá.",
  "home.emptyAllHiddenTitle": "Todas las historias ocultas",
  "home.emptyAllHiddenBody": "Todo lo que hay acá está oculto.",
  "home.emptyNoTagTitle": "No hay historias con esta etiqueta",
  "home.emptyNoTagBody": "Todavía no hay nada guardado con la etiqueta “{tag}”.",
  "home.emptySinceBody": "No se publicó nada en {since}.",
  "home.emptySearchTitle": "No se encontraron historias",
  "home.emptySearchBody": "Nada coincide con “{query}”. Probar otra búsqueda.",
  "home.emptySearchBodyNoQuery": "Nada coincide. Probar otra búsqueda.",
  "home.showAllTags": "Ver todas las etiquetas",
  "home.showVisible": "Ver historias visibles",
  "home.viewHidden": "Ver historias ocultas",
  "home.showAll": "Ver todas las historias",
  "home.showRead": "Ver historias leídas",
  "home.resetRead": "Reiniciar historial de lectura",
  "home.clearDate": "Quitar filtro de fecha",
  "home.clearSearch": "Limpiar búsqueda",
  "home.continueTitle": "Seguir leyendo",
  "home.clear": "Limpiar",
  "home.removeContinue": "Quitar de seguir leyendo",
  "home.stories": "Historias",
  "home.mostDiscussed": "Más comentadas",
  "home.latest": "Últimas",
  "home.commentsWord": "comentarios",
  "home.avg": "prom. {n} pts",
  "home.totalComments": "{n} comentarios en total",
  "home.moreResults": "Más resultados",
  "home.moreStories": "Más historias",
  "home.loadingMoreStatus": "Cargando más historias…",
  "home.loadingMore": "Cargando más…",
  "home.retryLoadMore": "Reintentar cargar más",
  "home.loadMore": "Cargar más historias",
  "home.loadMoreFailed": "No se pudieron cargar más historias ({error}).",

  // Saved-stories library feedback
  "library.exported.one": "Se exportó {n} historia guardada",
  "library.exported.other": "Se exportaron {n} historias guardadas",
  "library.imported.one": "Se importó {n} historia guardada",
  "library.imported.other": "Se importaron {n} historias guardadas",
  "library.nothingImported": "No se importaron historias nuevas",
  "library.importFailed": "Error al importar: el archivo de guardadas no es válido",
  "library.confirmClear": "Tocar de nuevo para borrar todas las guardadas",
  "library.cleared": "Guardadas borradas",

  // Command palette
  "palette.section.source": "Fuente",
  "palette.section.hnFeed": "Feed de HN",
  "palette.section.published": "Publicado",
  "palette.section.savedTags": "Etiquetas guardadas",
  "palette.section.actions": "Acciones",
  "palette.current": "Actual",
  "palette.on": "Activado",
  "palette.savedCount": "{n} guardadas",
  "palette.newCount": "{n} nuevas",
  "palette.hiddenCount": "{n} ocultas",
  "palette.showAll": "Ver todas las historias",
  "palette.showSaved": "Ver historias guardadas",
  "palette.showReadAndUnread": "Ver leídas y no leídas",
  "palette.showUnreadOnly": "Ver solo no leídas",
  "palette.showAnyAge": "Ver historias de cualquier fecha",
  "palette.showNewOnly": "Ver solo nuevas",
  "palette.showVisible": "Ver historias visibles",
  "palette.showHidden": "Ver historias ocultas",
  "palette.hideSelected": "Ocultar historia seleccionada",
  "palette.unhideSelected": "Mostrar historia seleccionada",
  "palette.refresh": "Actualizar historias",
  "palette.markRead": "Marcar como leídas",
  "palette.goTop": "Ir a la primera historia",
  "palette.shortcuts": "Atajos de teclado",

  // Story cards
  "card.addBookmark": "Guardar historia",
  "card.removeBookmark": "Quitar de guardadas",
  "card.hide": "Ocultar historia",
  "card.unhide": "Mostrar historia",
  "card.linkCopied": "Enlace copiado",
  "card.share": "Compartir {title}",
  "card.comments.one": "{count} comentario en {source}",
  "card.comments.other": "{count} comentarios en {source}",
  "card.commentsWord": "comentarios",
  "card.tags": "Etiquetas",
  "card.more": "+{n} más",
  "card.by": "por {author}",
  "card.new": "Nueva",
  "card.newSince": "Nueva desde la última visita",
  "card.read": "Leída",
  "card.openOriginal": "Abrir artículo original",
  "card.unit.points": "puntos",
  "card.unit.score": "puntos",
  "card.unit.reactions": "reacciones",
};

export const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, es };

/** Label keys for the shared enum values, so screens never hardcode copy. */
export const SOURCE_LABEL_KEY: Record<SourceKey, MessageKey> = {
  all: "source.all",
  hn: "source.hn",
  lobsters: "source.lobsters",
  devto: "source.devto",
  github: "source.github",
  rss: "source.rss",
};

export const SINCE_LABEL_KEY: Record<SinceKey, MessageKey> = {
  all: "since.all",
  "24h": "since.24h",
  "7d": "since.7d",
  "30d": "since.30d",
};

export const FEED_LABEL_KEY: Record<FeedKey, MessageKey> = {
  top: "feed.top",
  new: "feed.new",
  best: "feed.best",
  ask: "feed.ask",
  show: "feed.show",
  job: "feed.job",
};

export const FEED_HERO_KEY: Record<FeedKey, MessageKey> = {
  top: "feedHero.top",
  new: "feedHero.new",
  best: "feedHero.best",
  ask: "feedHero.ask",
  show: "feedHero.show",
  job: "feedHero.job",
};

/** HN takes its hero copy from the feed, so it is not part of this map. */
export const SOURCE_HERO_KEY: Record<Exclude<SourceKey, "hn">, MessageKey> = {
  all: "sourceHero.all",
  lobsters: "sourceHero.lobsters",
  devto: "sourceHero.devto",
  github: "sourceHero.github",
  rss: "sourceHero.rss",
};

/** Unit labels the API reports for a source's score. */
export const SCORE_UNIT_KEY: Record<string, MessageKey> = {
  points: "card.unit.points",
  score: "card.unit.score",
  reactions: "card.unit.reactions",
};

export type MessageParams = Record<string, string | number>;

export function translate(locale: Locale, key: MessageKey, params?: MessageParams): string {
  const template = dictionaries[locale][key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match
  );
}

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "es";
}
