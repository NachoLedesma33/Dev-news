import { FEED_KEYS, type FeedKey, type NewsItem } from "@/types/news";

const HN_BASE = "https://hacker-news.firebaseio.com/v0";
const ALGOLIA_BASE = "https://hn.algolia.com/api/v1";
const CACHE_TTL = 120_000;
const FETCH_TIMEOUT_MS = 8_000;

const FEED_ENDPOINTS: Record<FeedKey, string> = {
  top: "topstories",
  new: "newstories",
  best: "beststories",
  ask: "askstories",
  show: "showstories",
  job: "jobstories",
};

// Algolia tags per feed (verified live: story / ask_hn / show_hn / job)
const SEARCH_TAGS: Record<FeedKey, string> = {
  top: "story",
  new: "story",
  best: "story",
  ask: "ask_hn",
  show: "show_hn",
  job: "job",
};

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

interface AlgoliaHit {
  objectID: string;
  title?: string | null;
  url?: string | null;
  author?: string;
  points?: number | null;
  num_comments?: number | null;
  created_at?: string;
  story_text?: string | null;
  text?: string | null;
}

const cache = new Map<string, { data: NewsItem[]; timestamp: number }>();

function cached(key: string): NewsItem[] | null {
  const hit = cache.get(key);
  if (!hit || Date.now() - hit.timestamp > CACHE_TTL) return null;
  return hit.data;
}

function store(key: string, data: NewsItem[]) {
  cache.set(key, { data, timestamp: Date.now() });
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

function parseFeed(raw: string | null): FeedKey {
  return FEED_KEYS.includes(raw as FeedKey) ? (raw as FeedKey) : "top";
}

async function fetchFeedStories(feed: FeedKey): Promise<NewsItem[]> {
  const ids: number[] = await fetch(`${HN_BASE}/${FEED_ENDPOINTS[feed]}.json`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).then((r) => {
    if (!r.ok) throw new Error(`HN API ${r.status}`);
    return r.json();
  });

  // Preserve HN's own ranking order (feeds are already ranked) — do NOT re-sort by time.
  // Jobs have no score/comments, Ask/Show often no url: normalization below handles nulls.
  const items: (HnItem | null)[] = await mapWithConcurrency(ids.slice(0, 30), 10, (id) =>
    fetch(`${HN_BASE}/item/${id}.json`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
  );

  return items
    .filter((item): item is HnItem => item !== null && !!item.title && (item.type === "story" || item.type === "job"))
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
}

async function searchStories(feed: FeedKey, query: string): Promise<NewsItem[]> {
  const params = new URLSearchParams({
    query,
    tags: SEARCH_TAGS[feed],
    hitsPerPage: "30",
  });
  const res = await fetch(`${ALGOLIA_BASE}/search?${params}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HN Algolia API ${res.status}`);
  const body = (await res.json()) as { hits?: AlgoliaHit[] };

  return (body.hits ?? [])
    .filter((hit) => !!hit.title)
    .map((hit) => {
      const id = Number(hit.objectID);
      const createdSec = hit.created_at ? Math.floor(Date.parse(hit.created_at) / 1000) : 0;
      const text = hit.story_text ?? hit.text ?? null;
      return {
        id,
        title: stripHtml(hit.title!),
        points: hit.points ?? 0,
        author: hit.author ?? "unknown",
        published: formatTime(Number.isNaN(createdSec) ? 0 : createdSec),
        url: hit.url ?? null,
        text: text ? stripHtml(text) : null,
        comments: hit.num_comments ?? 0,
        discussUrl: `https://news.ycombinator.com/item?id=${id}`,
        domain: domainOf(hit.url ?? null),
      };
    });
}

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const feed = parseFeed(searchParams.get("feed"));
  const query = (searchParams.get("q") ?? "").trim();
  const cacheKey = query ? `search:${feed}:${query.toLowerCase()}` : `feed:${feed}`;

  const hit = cached(cacheKey);
  if (hit) return Response.json(hit);

  try {
    const stories = query ? await searchStories(feed, query) : await fetchFeedStories(feed);
    store(cacheKey, stories);
    return Response.json(stories);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}
