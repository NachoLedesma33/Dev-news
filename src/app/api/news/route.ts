import type { NewsItem } from "@/types/news";

const HN_BASE = "https://hacker-news.firebaseio.com/v0";
const CACHE_TTL = 120_000;

interface HnItem {
  id: number;
  title?: string;
  score?: number;
  by?: string;
  time?: number;
  url?: string;
  text?: string;
  descendants?: number;
  type?: string;
}

let cache: { data: NewsItem[]; timestamp: number } | null = null;

function isExpired() {
  return !cache || Date.now() - cache.timestamp > CACHE_TTL;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** HN `text`/`title` arrive HTML-encoded (&lt;p&gt;, &amp;#x2F; …). Strip tags + decode entities so cards never show raw markup. */
function stripHtml(raw: string): string {
  const noTags = raw.replace(/<[^>]*>/g, " ");
  const decoded = noTags.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (m, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = parseInt(entity.slice(2), 16);
      return Number.isNaN(code) ? m : String.fromCodePoint(code);
    }
    if (entity.startsWith("#")) {
      const code = parseInt(entity.slice(1), 10);
      return Number.isNaN(code) ? m : String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[entity] ?? m;
  });
  return decoded.replace(/\s+/g, " ").trim();
}

function domainOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function formatTime(ts: number): string {
  return new Date(ts * 1000).toISOString().replace("T", " ").replace(/\.\d{3}Z/, " UTC");
}

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isExpired()) {
    return Response.json(cache!.data);
  }

  try {
    const ids: number[] = await fetch(`${HN_BASE}/topstories.json`).then((r) => {
      if (!r.ok) throw new Error(`HN API ${r.status}`);
      return r.json();
    });

    // Preserve HN's own ranking order (topstories is already ranked) — do NOT re-sort by time.
    const items: (HnItem | null)[] = await mapWithConcurrency(ids.slice(0, 30), 10, (id) =>
      fetch(`${HN_BASE}/item/${id}.json`, { signal: AbortSignal.timeout(8_000) })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
    );

    const stories: NewsItem[] = items
      .filter((item): item is HnItem => item !== null && item.type === "story" && !!item.title)
      .map((item) => ({
        id: item.id,
        title: stripHtml(item.title!),
        points: item.score ?? 0,
        author: item.by ?? "unknown",
        published: formatTime(item.time ?? 0),
        url: item.url ?? null,
        text: item.text ? stripHtml(item.text) : null,
        comments: item.descendants ?? 0,
        discussUrl: `https://news.ycombinator.com/item?id=${item.id}`,
        domain: domainOf(item.url ?? null),
      }));

    cache = { data: stories, timestamp: Date.now() };
    return Response.json(stories);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}
