import { FEED_KEYS, PAGE_SIZE, SINCE_KEYS, SINCE_SECONDS, SOURCE_KEYS, type FeedKey, type NewsComment, type NewsItem, type SinceKey, type SourceKey } from "@/types/news";

const HN_BASE = "https://hacker-news.firebaseio.com/v0";
const ALGOLIA_BASE = "https://hn.algolia.com/api/v1";
const CACHE_TTL = 120_000;
const FETCH_TIMEOUT_MS = 8_000;
const USER_AGENT = "DevNews/1.0 (+https://github.com/NachoLedesma33)";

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
  kids?: number[];
  deleted?: boolean;
  dead?: boolean;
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

// GitHub releases + RSS change slowly and GitHub unauthenticated API is rate-limited (60/h/IP)
// — cache those sources much longer than the live HN feeds.
const LONG_CACHE_TTL = 1_800_000;
function ttlForKey(key: string): number {
  return key.startsWith("github") || key.startsWith("rss") ? LONG_CACHE_TTL : CACHE_TTL;
}

function cached(key: string): NewsItem[] | null {
  const hit = cache.get(key);
  if (!hit || Date.now() - hit.timestamp > ttlForKey(key)) return null;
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

function formatIso(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(ms) ? formatTime(0) : formatTime(Math.floor(ms / 1000));
}

function truncateText(raw: string | null | undefined, max = 500): string | null {
  if (!raw) return null;
  const clean = stripHtml(raw);
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean;
}

/** Release bodies / markdown fallbacks arrive as Markdown — keep readable plain text, drop syntax + link URLs. */
function stripMarkdown(raw: string): string {
  return raw
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*(---+|\*\*\*+|___+)\s*$/gm, " ")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/`{1,3}([^`]*)`{1,3}/g, "$1")
    .replace(/(\*|_)(.*?)\1/g, "$2");
}

function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return fields.some((f) => (f ?? "").toLowerCase().includes(q));
}

async function fetchJson<T>(url: string, timeoutMs: number = FETCH_TIMEOUT_MS): Promise<T> {
  const headers: Record<string, string> = { "user-agent": USER_AGENT, accept: "application/json" };
  // Optional server-side token raises GitHub API limit from 60/h/IP to 5000/h. Never sent to client.
  if (url.startsWith("https://api.github.com/") && process.env.GITHUB_TOKEN) {
    headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers,
  });
  if (!res.ok) throw new Error(`Upstream ${res.status} for ${url}`);
  return res.json() as Promise<T>;
}

function parseFeed(raw: string | null): FeedKey {
  return FEED_KEYS.includes(raw as FeedKey) ? (raw as FeedKey) : "top";
}

function parseSource(raw: string | null): SourceKey {
  return SOURCE_KEYS.includes(raw as SourceKey) ? (raw as SourceKey) : "hn";
}

function parsePage(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 1;
}

function parseSince(raw: string | null): SinceKey {
  return SINCE_KEYS.includes(raw as SinceKey) ? (raw as SinceKey) : "all";
}

function sinceCutoffMs(since: SinceKey): number {
  const seconds = SINCE_SECONDS[since];
  return seconds ? Date.now() - seconds * 1000 : 0;
}

function filterSince(items: NewsItem[], since: SinceKey): NewsItem[] {
  if (since === "all") return items;
  const cutoff = sinceCutoffMs(since);
  return items.filter((item) => timestampOf(item.published) >= cutoff);
}

function hnDiscussUrl(id: number): string {
  return `https://news.ycombinator.com/item?id=${id}`;
}

function hnAuthorUrl(author: string): string {
  return `https://news.ycombinator.com/user?id=${encodeURIComponent(author)}`;
}

function mapHnItem(item: HnItem): NewsItem {
  return {
    id: `hn:${item.id}`,
    source: "hn",
    title: stripHtml(item.title ?? ""),
    points: item.score ?? 0,
    scoreLabel: "points",
    author: item.by ?? "unknown",
    authorUrl: hnAuthorUrl(item.by ?? "unknown"),
    published: formatTime(item.time ?? 0),
    url: item.url ?? null,
    text: item.text ? stripHtml(item.text) : null,
    comments: item.descendants ?? 0,
    discussUrl: hnDiscussUrl(item.id),
    domain: domainOf(item.url ?? null),
  };
}

async function fetchFeedStories(feed: FeedKey, page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  const ids: number[] = await fetch(`${HN_BASE}/${FEED_ENDPOINTS[feed]}.json`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).then((r) => {
    if (!r.ok) throw new Error(`HN API ${r.status}`);
    return r.json();
  });

  const fetchOne = (id: number) =>
    fetch(`${HN_BASE}/item/${id}.json`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null) as Promise<HnItem | null>;

  // Preserve HN's own ranking order (feeds are already ranked) — do NOT re-sort by time.
  // Jobs have no score/comments, Ask/Show often no url: normalization below handles nulls.
  if (since === "all") {
    const offset = (page - 1) * PAGE_SIZE;
    const items = await mapWithConcurrency(ids.slice(offset, offset + PAGE_SIZE), 10, fetchOne);
    return items
      .filter((item): item is HnItem => item !== null && !!item.title && (item.type === "story" || item.type === "job"))
      .map(mapHnItem);
  }

  // Date-filtered pages are windows over the filtered ranking: scan ranked ids in
  // chunks until this page is full (or the feed is exhausted), keeping HN order.
  const cutoff = sinceCutoffMs(since);
  const target = page * PAGE_SIZE;
  const collected: NewsItem[] = [];
  for (let start = 0; start < ids.length && collected.length < target; start += 60) {
    const batch = await mapWithConcurrency(ids.slice(start, start + 60), 10, fetchOne);
    for (const item of batch) {
      if (!item?.title || (item.type !== "story" && item.type !== "job")) continue;
      if ((item.time ?? 0) * 1000 < cutoff) continue;
      collected.push(mapHnItem(item));
      if (collected.length >= target) break;
    }
  }
  return collected.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

async function searchStories(feed: FeedKey, query: string, page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  const params = new URLSearchParams({
    query,
    tags: SEARCH_TAGS[feed],
    hitsPerPage: String(PAGE_SIZE),
    page: String(page - 1), // Algolia pages are 0-based.
  });
  if (since !== "all") {
    // HN Algolia hits carry created_at_i (epoch seconds) — filter server-side (verified live).
    params.set("numericFilters", `created_at_i >= ${Math.floor(sinceCutoffMs(since) / 1000)}`);
  }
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
        id: `hn:${id}`,
        source: "hn" as const,
        title: stripHtml(hit.title!),
        points: hit.points ?? 0,
        scoreLabel: "points",
        author: hit.author ?? "unknown",
        authorUrl: hnAuthorUrl(hit.author ?? "unknown"),
        published: formatTime(Number.isNaN(createdSec) ? 0 : createdSec),
        url: hit.url ?? null,
        text: text ? stripHtml(text) : null,
        comments: hit.num_comments ?? 0,
        discussUrl: hnDiscussUrl(id),
        domain: domainOf(hit.url ?? null),
      };
    });
}

interface LobstersComment {
  short_id?: string;
  created_at?: string;
  comment_plain?: string;
  comment?: string;
  depth?: number;
  is_deleted?: boolean;
  is_moderated?: boolean;
  commenting_user?: { username?: string } | string | null;
}

interface LobstersItem {
  short_id: string;
  created_at?: string;
  title?: string;
  url?: string;
  score?: number;
  comment_count?: number;
  description_plain?: string;
  description?: string;
  submitter_user?: string;
  tags?: string[];
  comments_url?: string;
  comments?: LobstersComment[];
}

interface DevComment {
  id_code?: string;
  id?: number;
  created_at?: string;
  body_html?: string;
  body_markdown?: string;
  user?: { username?: string };
  children?: DevComment[];
}

function mapLobstersItem(item: LobstersItem, detail = false): NewsItem {
  const url = item.url || item.comments_url || null;
  return {
    id: `lobsters:${item.short_id}`,
    source: "lobsters",
    title: stripHtml(item.title ?? ""),
    points: item.score ?? 0,
    scoreLabel: "score",
    author: item.submitter_user ?? "unknown",
    authorUrl: item.submitter_user ? `https://lobste.rs/~${item.submitter_user}` : null,
    published: formatIso(item.created_at),
    url,
    text: truncateText(item.description_plain || item.description, detail ? 8000 : 500),
    comments: item.comment_count ?? 0,
    discussUrl: item.comments_url,
    domain: domainOf(url),
  };
}

async function fetchLobsters(query: string, page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  // hottest.json ignores ?page= (verified live: page 2 returns page 1) — single page only.
  if (page > 1) return [];
  const data = await fetchJson<LobstersItem[]>("https://lobste.rs/hottest.json");
  const items = data
    .filter((item) => !!item.title && !!item.short_id)
    .filter((item) => matchesQuery(query, item.title, item.description_plain, (item.tags ?? []).join(" ")))
    .map((item) => mapLobstersItem(item));
  return filterSince(items, since).slice(0, PAGE_SIZE);
}

interface DevToArticle {
  id: number;
  title?: string;
  description?: string;
  url?: string;
  comments_count?: number;
  positive_reactions_count?: number;
  public_reactions_count?: number;
  published_at?: string;
  created_at?: string;
  cover_image?: string | null;
  tag_list?: string[];
  body_markdown?: string | null;
  body_html?: string | null;
  user?: { username?: string };
}

function mapDevArticle(a: DevToArticle, detail = false): NewsItem {
  const username = a.user?.username ?? "unknown";
  return {
    id: `devto:${a.id}`,
    source: "devto",
    title: stripHtml(a.title ?? ""),
    points: a.positive_reactions_count ?? a.public_reactions_count ?? 0,
    scoreLabel: "reactions",
    author: username,
    authorUrl: `https://dev.to/${username}`,
    published: formatIso(a.published_at ?? a.created_at),
    url: a.url ?? null,
    // Detail gets the full body (HTML stripped; markdown fallback passed through stripMarkdown).
    text: detail
      ? truncateText(a.body_html || (a.body_markdown ? stripMarkdown(a.body_markdown) : null) || a.description, 8000)
      : truncateText(a.description),
    comments: a.comments_count ?? 0,
    discussUrl: a.url,
    domain: domainOf(a.url ?? null),
    image: a.cover_image ?? null,
  };
}

async function fetchDevTo(query: string, page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  // DEV.to public API has no reliable full-text search or date param — fetch wide top slices and filter here.
  const toItems = (data: DevToArticle[]) =>
    filterSince(
      data
        .filter((a) => !!a.title)
        .filter((a) => matchesQuery(query, a.title, a.description, (a.tag_list ?? []).join(" ")))
        .map((a) => mapDevArticle(a)),
      since
    );

  if (since === "all") {
    const perPage = query ? 100 : PAGE_SIZE;
    const data = await fetchJson<DevToArticle[]>(`https://dev.to/api/articles?top=7&per_page=${perPage}&page=${page}`);
    return toItems(data).slice(0, PAGE_SIZE);
  }

  // Filtered pages are windows over the filtered list: scan upstream pages until
  // this page is full (cap 3 pages = 300 candidates to bound latency).
  const target = page * PAGE_SIZE;
  const collected: NewsItem[] = [];
  for (let upstreamPage = 1; upstreamPage <= 3 && collected.length < target; upstreamPage++) {
    let data: DevToArticle[];
    try {
      data = await fetchJson<DevToArticle[]>(`https://dev.to/api/articles?top=7&per_page=100&page=${upstreamPage}`);
    } catch {
      if (upstreamPage === 1) throw new Error("DEV.to articles unavailable");
      break;
    }
    if (!data.length) break;
    collected.push(...toItems(data));
  }
  return collected.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

interface GithubRelease {
  tag_name?: string;
  name?: string | null;
  html_url?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string | null;
  created_at?: string;
  body?: string | null;
}

const GITHUB_REPOS = [
  "vercel/next.js",
  "react/react",
  "nodejs/node",
  "astral-sh/uv",
  "rust-lang/rust",
  "tailwindlabs/tailwindcss",
  "denoland/deno",
  "oven-sh/bun",
  "astral-sh/ruff",
] as const;

function mapGithubRelease(repo: string, release: GithubRelease, detail = false): NewsItem {
  const name = release.name?.trim();
  const title = name && name !== release.tag_name ? `${repo}: ${stripHtml(name)}` : `${repo} ${release.tag_name}`;
  return {
    id: `github:${repo}@${release.tag_name}`,
    source: "github",
    title,
    points: 0,
    author: repo,
    authorUrl: `https://github.com/${repo}`,
    published: formatIso(release.published_at ?? release.created_at),
    url: release.html_url ?? null,
    text: release.body ? truncateText(stripMarkdown(release.body), detail ? 8000 : 500) : null,
    comments: 0,
    domain: domainOf(release.html_url ?? null),
  };
}

async function fetchGithubReleases(query: string, page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  const perRepo = await Promise.allSettled(
    // 15s timeout: React's 50-release payload is large and slow under concurrency.
    GITHUB_REPOS.map((repo) => fetchJson<GithubRelease[]>(`https://api.github.com/repos/${repo}/releases?per_page=50&page=${page}`, 15_000))
  );
  const collected: { repo: string; release: GithubRelease }[] = [];
  perRepo.forEach((result, i) => {
    if (result.status !== "fulfilled") return;
    for (const release of result.value) {
      // Some repos (Node) publish alphas/canaries without the prerelease flag — filter by tag too.
      if (!release.tag_name || release.draft || release.prerelease) continue;
      if (/-(alpha|beta|rc|canary|nightly|dev|pre)(\.|$)/i.test(release.tag_name)) continue;
      collected.push({ repo: GITHUB_REPOS[i]!, release });
    }
  });
  if (collected.length === 0) {
    // Beyond the last upstream page is an empty page, not an outage.
    if (page > 1) return [];
    throw new Error("GitHub releases unavailable");
  }

  // Releases are chronological by nature — newest first across repos.
  collected.sort((a, b) => Date.parse(b.release.published_at ?? b.release.created_at ?? "") - Date.parse(a.release.published_at ?? a.release.created_at ?? ""));

  // Cap per repo so high-frequency repos (uv, Node) don't crowd out the rest.
  const perRepoCount = new Map<string, number>();
  const capped = collected.filter(({ repo }) => {
    const n = (perRepoCount.get(repo) ?? 0) + 1;
    if (n > 6) return false;
    perRepoCount.set(repo, n);
    return true;
  });

  const matched = capped
    .map(({ repo, release }) => {
      const item = mapGithubRelease(repo, release);
      return { item, haystack: `${item.title} ${item.text ?? ""} ${repo}` };
    })
    .filter(({ haystack }) => matchesQuery(query, haystack))
    .map(({ item }) => item);
  return filterSince(matched, since).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

interface RssFeedDef {
  name: string;
  url: string;
}

const RSS_FEEDS: RssFeedDef[] = [
  { name: "Rust Blog", url: "https://blog.rust-lang.org/feed.xml" },
  { name: "Vercel", url: "https://vercel.com/changelog/feed.xml" },
  { name: "Python Insider", url: "https://blog.python.org/feeds/posts/default" },
  { name: "Cloudflare Blog", url: "https://blog.cloudflare.com/rss/" },
  { name: "OpenAI", url: "https://openai.com/news/rss.xml" },
  { name: "GitHub Changelog", url: "https://github.blog/changelog/feed/" },
  { name: "Smashing Magazine", url: "https://www.smashingmagazine.com/feed/" },
  { name: "Ars Technica", url: "https://arstechnica.com/feed/" },
  { name: "CSS-Tricks", url: "https://css-tricks.com/feed/" },
  { name: "Real Python", url: "https://realpython.com/atom.xml" },
  { name: "Kubernetes Blog", url: "https://kubernetes.io/feed.xml" },
  { name: "Docker Blog", url: "https://www.docker.com/blog/feed/" },
];

function xmlTagText(block: string, names: string[]): string | null {
  for (const name of names) {
    const match = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
    if (match?.[1]) {
      const unwrapped = match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
      const clean = stripHtml(unwrapped);
      if (clean) return clean;
    }
  }
  return null;
}

function xmlLink(block: string): string | null {
  const textLink = block.match(/<link[^>]*>([^<\s]+)<\/link>/i);
  if (textLink?.[1]) return textLink[1].trim();
  const hrefs = [...block.matchAll(/<link[^>]*href="([^"]+)"/gi)].map((m) => m[1]!);
  return hrefs.find((h) => !/feed\.xml|\/atom$|rss/i.test(h)) ?? hrefs[0] ?? null;
}

function hashId(raw: string): string {
  let hash = 5381;
  for (let i = 0; i < raw.length; i++) hash = ((hash << 5) + hash + raw.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

function xmlImage(block: string): string | null {
  const media = block.match(/<media:(?:content|thumbnail)[^>]*\burl="([^"]+)"/i);
  if (media?.[1]) return media[1];
  for (const enc of block.matchAll(/<enclosure\b[^>]*>/gi)) {
    const tag = enc[0];
    if (!/\btype="(?:image\/)[^"]*"/i.test(tag)) continue;
    const url = tag.match(/\burl="([^"]+)"/i)?.[1];
    if (url) return url;
  }
  const img = block.match(/<img[^>]*\bsrc="([^"]+)"/i);
  return img?.[1] ?? null;
}

function parseFeedXml(xml: string, feedName: string): NewsItem[] {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  const items: NewsItem[] = [];
  for (const block of blocks) {
    const title = xmlTagText(block, ["title"]);
    const link = xmlLink(block);
    if (!title || !link) continue;
    const dateRaw = xmlTagText(block, ["pubDate", "published", "updated", "dc:date"]);
    const guid = xmlTagText(block, ["guid", "id"]) ?? link;
    const description = xmlTagText(block, ["description", "summary", "content:encoded"]);
    const imageRaw = xmlImage(block);
    const image = imageRaw && /^https?:\/\//i.test(imageRaw) ? imageRaw : null;
    const host = domainOf(link) ?? "rss";
    items.push({
      id: `rss:${host}:${hashId(`${link}|${guid}`)}`,
      source: "rss",
      title,
      points: 0,
      author: feedName,
      authorUrl: null,
      published: formatIso(dateRaw),
      url: link,
      text: description ? truncateText(description, 400) : null,
      comments: 0,
      domain: host,
      ...(image ? { image } : {}),
    });
  }
  return items;
}

// Fetching all 12 feeds is the expensive part of every RSS response, and the
// detail path used to redo it twice per click (item scan + related). Memoize
// the merged, sorted list: the "rss:" cache prefix already gives it the 30 min
// TTL, and concurrent callers share one in-flight fetch.
let rssAllInFlight: Promise<NewsItem[]> | null = null;

async function fetchRssAll(): Promise<NewsItem[]> {
  const hit = cached("rss:all");
  if (hit) return hit;
  if (!rssAllInFlight) {
    rssAllInFlight = (async () => {
      const perFeed = await Promise.allSettled(
        RSS_FEEDS.map(async (feed) => {
          const res = await fetch(feed.url, {
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
            headers: { "user-agent": USER_AGENT },
          });
          if (!res.ok) throw new Error(`RSS ${res.status} for ${feed.name}`);
          const xml = (await res.text()).slice(0, 2_000_000);
          return parseFeedXml(xml, feed.name);
        }),
      );
      const all = perFeed.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      all.sort((a, b) => timestampOf(b.published) - timestampOf(a.published));
      return all;
    })()
      .then((all) => {
        if (all.length > 0) store("rss:all", all);
        rssAllInFlight = null;
        return all;
      })
      .catch((error) => {
        rssAllInFlight = null;
        throw error;
      });
  }
  return rssAllInFlight;
}

async function fetchRss(query: string, page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  const all = await fetchRssAll();
  if (all.length === 0) throw new Error("RSS feeds unavailable");

  // Cap per feed so prolific feeds (OpenAI) don't crowd out quieter ones (Rust, Python).
  const perFeedCount = new Map<string, number>();
  const matched = all
    .filter((item) => {
      const n = (perFeedCount.get(item.author) ?? 0) + 1;
      if (n > 8) return false;
      perFeedCount.set(item.author, n);
      return true;
    })
    .filter((item) => matchesQuery(query, item.title, item.text, item.author));
  return filterSince(matched, since).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

function timestampOf(published: string): number {
  const ms = Date.parse(published.replace(" UTC", "Z"));
  return Number.isNaN(ms) ? 0 : ms;
}

// Slice 10: mixed "All sources" timeline. Each source contributes its first page
// (HN Top), merged newest-first; scores stay per-source on the cards (never summed).
// Pages are windows over that merged pool, and one source failing never empties the rest.
async function fetchAll(query: string, page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  const settled = await Promise.allSettled([
    query ? searchStories("top", query, 1, since) : fetchFeedStories("top", 1, since),
    fetchLobsters(query, 1, since),
    fetchDevTo(query, 1, since),
    fetchGithubReleases(query, 1, since),
    fetchRss(query, 1, since),
  ]);
  const collected = settled.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  if (!collected.length) throw new Error("All sources unavailable");
  collected.sort((a, b) => timestampOf(b.published) - timestampOf(a.published));
  const seen = new Set<string>();
  const deduped = collected.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  return deduped.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
}

async function fetchSingleItem(source: SourceKey, uid: string): Promise<NewsItem | null> {
  if (source === "all") {
    // Mixed-feed cards carry their real source in the uid prefix — detail resolves by that.
    const derived = uid.split(":")[0];
    return derived && derived !== "all" && SOURCE_KEYS.includes(derived as SourceKey)
      ? fetchSingleItem(derived as SourceKey, uid)
      : null;
  }
  const prefix = `${source}:`;
  if (!uid.startsWith(prefix)) return null;
  const rest = uid.slice(prefix.length);

  switch (source) {
    case "hn": {
      if (!/^\d+$/.test(rest)) return null;
      const item = (await fetch(`${HN_BASE}/item/${rest}.json`, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as HnItem | null;
      return item?.title ? mapHnItem(item) : null;
    }
    case "lobsters": {
      const item = await fetchJson<LobstersItem>(`https://lobste.rs/s/${encodeURIComponent(rest)}.json`).catch(() => null);
      return item?.title ? mapLobstersItem(item, true) : null;
    }
    case "devto": {
      if (!/^\d+$/.test(rest)) return null;
      const article = await fetchJson<DevToArticle>(`https://dev.to/api/articles/${rest}`).catch(() => null);
      return article?.title ? mapDevArticle(article, true) : null;
    }
    case "github": {
      const at = rest.lastIndexOf("@");
      if (at <= 0) return null;
      const repo = rest.slice(0, at);
      const tag = rest.slice(at + 1);
      // Paginated lists can surface releases past the first 50 — scan up to page 3 before giving up.
      for (const p of [1, 2, 3]) {
        const releases = await fetchJson<GithubRelease[]>(`https://api.github.com/repos/${repo}/releases?per_page=50&page=${p}`, 15_000).catch(() => null);
        const release = releases?.find((r) => r.tag_name === tag);
        if (release) return mapGithubRelease(repo, release, true);
        if (!releases || releases.length < 50) break;
      }
      return null;
    }
    case "rss": {
      // A paginated RSS item may live past page 1 — scan the capped list's pages.
      for (const p of [1, 2, 3]) {
        const all = await fetchRss("", p).catch(() => [] as NewsItem[]);
        const found = all.find((i) => i.id === uid);
        if (found) return found;
        if (all.length < PAGE_SIZE) break;
      }
      return null;
    }
  }
}

// --- Slice 8: in-app discussion comments on the detail view (HN / Lobsters / DEV.to) ---

const MAX_COMMENTS = 40;
const MAX_COMMENT_DEPTH = 2;

async function fetchHnJson(id: number): Promise<HnItem | null> {
  return (await fetch(`${HN_BASE}/item/${id}.json`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)) as HnItem | null;
}

interface AlgoliaComment {
  id: number;
  author?: string | null;
  text?: string | null;
  created_at?: string | null;
  type?: string | null;
  children?: AlgoliaComment[] | null;
}

async function fetchHnComments(rootId: number): Promise<NewsComment[]> {
  // Algolia's items endpoint returns the full comment tree in ONE request,
  // replacing the old per-comment Firebase fetches (40+ RTTs, IP-paced by
  // Firebase). Flattened here to the same DFS pre-order, caps and plain
  // text the Firebase walk produced.
  const data = await fetchJson<AlgoliaComment>(`https://hn.algolia.com/api/v1/items/${rootId}`).catch(() => null);
  if (!data?.children?.length) return [];
  const out: NewsComment[] = [];
  const walk = (nodes: AlgoliaComment[], depth: number): void => {
    if (depth > MAX_COMMENT_DEPTH) return;
    for (const node of nodes) {
      if (out.length >= MAX_COMMENTS) return;
      const text = truncateText(node.text, 1000);
      if (!text || (node.type != null && node.type !== "comment")) continue;
      const author = node.author ?? "unknown";
      out.push({
        id: `hn:${node.id}`,
        author,
        authorUrl: `https://news.ycombinator.com/user?id=${encodeURIComponent(author)}`,
        published: formatIso(node.created_at),
        text,
        depth,
      });
      if (node.children?.length) walk(node.children, depth + 1);
    }
  };
  walk(data.children, 0);
  return out;
}

async function fetchLobstersComments(shortId: string): Promise<NewsComment[]> {
  const data = await fetchJson<LobstersItem>(`https://lobste.rs/s/${encodeURIComponent(shortId)}.json`).catch(() => null);
  if (!data?.comments) return [];
  const out: NewsComment[] = [];
  for (const c of data.comments) {
    if (out.length >= MAX_COMMENTS) break;
    if (c.is_deleted || c.is_moderated) continue;
    const text = truncateText(c.comment_plain || c.comment, 1000);
    if (!text) continue;
    const username =
      typeof c.commenting_user === "string" ? c.commenting_user : (c.commenting_user?.username ?? "unknown");
    out.push({
      id: `lobsters:${c.short_id ?? out.length}`,
      author: username,
      authorUrl: username !== "unknown" ? `https://lobste.rs/~${username}` : null,
      published: formatIso(c.created_at),
      text,
      depth: Math.min(c.depth ?? 0, MAX_COMMENT_DEPTH),
    });
  }
  return out;
}

function flattenDevComments(list: DevComment[], depth: number, out: NewsComment[]): void {
  for (const c of list) {
    if (out.length >= MAX_COMMENTS) return;
    const text = truncateText(c.body_html || c.body_markdown, 1000);
    const username = c.user?.username ?? "unknown";
    if (text) {
      out.push({
        id: `devto:${c.id_code ?? c.id ?? out.length}`,
        author: username,
        authorUrl: `https://dev.to/${username}`,
        published: formatIso(c.created_at),
        text,
        depth: Math.min(depth, MAX_COMMENT_DEPTH),
      });
    }
    if (c.children?.length) flattenDevComments(c.children, depth + 1, out);
  }
}

async function fetchDevComments(articleId: string): Promise<NewsComment[]> {
  if (!/^\d+$/.test(articleId)) return [];
  const data = await fetchJson<DevComment[]>(`https://dev.to/api/comments?a_id=${articleId}`).catch(() => null);
  if (!Array.isArray(data)) return [];
  const out: NewsComment[] = [];
  flattenDevComments(data, 0, out);
  return out;
}

async function fetchComments(source: SourceKey, uid: string): Promise<NewsComment[]> {
  // Best-effort: discussion must never take down the detail view.
  try {
    const prefix = `${source}:`;
    if (!uid.startsWith(prefix)) return [];
    const rest = uid.slice(prefix.length);
    switch (source) {
      case "hn":
        return /^\d+$/.test(rest) ? await fetchHnComments(Number(rest)) : [];
      case "lobsters":
        return await fetchLobstersComments(rest);
      case "devto":
        return await fetchDevComments(rest);
      default:
        return [];
    }
  } catch {
    return [];
  }
}

async function fetchRelated(source: SourceKey, excludeId: string): Promise<NewsItem[]> {
  try {
    // Reuse the list response the user just saw (same cache keys the GET
    // handler stores under) instead of refetching every source per click.
    // RSS needs no key: fetchRssAll memoizes the merged feed list itself.
    const listCacheKey =
      source === "hn"
        ? "hn:feed:top:p1"
        : source === "lobsters"
          ? "lobsters:p1"
          : source === "devto"
            ? "devto:p1"
            : source === "github"
              ? "github:p1"
              : null;
    const hit = listCacheKey ? cached(listCacheKey) : null;
    const list =
      hit ??
      (source === "hn"
        ? await fetchFeedStories("top")
        : source === "lobsters"
          ? await fetchLobsters("")
          : source === "devto"
            ? await fetchDevTo("")
            : source === "github"
              ? await fetchGithubReleases("")
              : await fetchRss(""));
    return list.filter((i) => i.id !== excludeId).slice(0, 6);
  } catch {
    return [];
  }
}

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const source = parseSource(searchParams.get("source"));
  const feed = parseFeed(searchParams.get("feed"));
  const query = (searchParams.get("q") ?? "").trim();
  const itemParam = (searchParams.get("item") ?? "").trim();
  const page = parsePage(searchParams.get("page"));
  const since = parseSince(searchParams.get("since"));

  // Detail view: ?item=<namespaced uid> -> { item, related } (404 when the item no longer resolves).
  if (itemParam) {
    try {
      // Comments key off the uid alone (source prefix + id), so start that
      // fetch alongside the item instead of serializing item -> comments.
      const derivedRaw = source === "all" ? itemParam.split(":")[0] : source;
      const derived = (SOURCE_KEYS.includes(derivedRaw as SourceKey) ? derivedRaw : source) as SourceKey;
      const commentsPromise = fetchComments(derived, itemParam);
      const item = await fetchSingleItem(source, itemParam);
      if (!item) return Response.json({ error: "Not found" }, { status: 404 });
      const [related, comments] = await Promise.all([
        fetchRelated(item.source, item.id),
        commentsPromise,
      ]);
      return Response.json({ item, related, comments });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      return Response.json({ error: message }, { status: 500 });
    }
  }

  const sinceSuffix = since === "all" ? "" : `:since-${since}`;
  const cacheKey =
    source === "hn"
      ? query
        ? `hn:search:${feed}:${query.toLowerCase()}:p${page}${sinceSuffix}`
        : `hn:feed:${feed}:p${page}${sinceSuffix}`
      : query
        ? `${source}:${query.toLowerCase()}:p${page}${sinceSuffix}`
        : `${source}:p${page}${sinceSuffix}`;

  const hit = cached(cacheKey);
  if (hit) return Response.json(hit);

  try {
    let stories: NewsItem[];
    switch (source) {
      case "lobsters":
        stories = await fetchLobsters(query, page, since);
        break;
      case "devto":
        stories = await fetchDevTo(query, page, since);
        break;
      case "github":
        stories = await fetchGithubReleases(query, page, since);
        break;
      case "rss":
        stories = await fetchRss(query, page, since);
        break;
      case "all":
        stories = await fetchAll(query, page, since);
        break;
      default:
        stories = query ? await searchStories(feed, query, page, since) : await fetchFeedStories(feed, page, since);
    }
    store(cacheKey, stories);
    return Response.json(stories);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return Response.json({ error: message }, { status: 500 });
  }
}
