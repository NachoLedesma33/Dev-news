import type { NewsItem } from "@/types/news";

// Story-to-story navigation queue: when a story is opened from a list, home
// stores the visible list ({id, title} refs) here so the reading view can
// offer previous/next story links and arrow-key navigation. Session-scoped:
// a fresh tab or a shared direct link simply has no queue and shows no nav.
const NAV_KEY = "devnews-nav-queue-v1";
const MAX_QUEUE = 120;

export interface StoryRef {
  id: string;
  title: string;
}

type StoryLike = Pick<NewsItem, "id" | "title">;

export function storeStoryQueue(items: StoryLike[]) {
  try {
    const refs: StoryRef[] = [];
    const seen = new Set<string>();
    for (const item of items) {
      if (!item?.id?.includes(":") || !item.title?.trim() || seen.has(item.id)) continue;
      seen.add(item.id);
      refs.push({ id: item.id, title: item.title });
      if (refs.length >= MAX_QUEUE) break;
    }
    sessionStorage.setItem(NAV_KEY, JSON.stringify(refs));
  } catch {
    // sessionStorage unavailable (private mode caps, blocked storage) — nav is optional.
  }
}

export function loadStoryQueue(): StoryRef[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(NAV_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const refs: StoryRef[] = [];
    for (const entry of parsed) {
      if (typeof entry !== "object" || entry === null) continue;
      const { id, title } = entry as StoryRef;
      if (typeof id !== "string" || !id.includes(":") || typeof title !== "string" || !title.trim() || seen.has(id)) continue;
      seen.add(id);
      refs.push({ id, title });
      if (refs.length >= MAX_QUEUE) break;
    }
    return refs;
  } catch {
    return [];
  }
}
