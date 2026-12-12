export const PAGE_SIZE = 30;

export const FEED_KEYS = ["top", "new", "best", "ask", "show", "job"] as const;
export type FeedKey = (typeof FEED_KEYS)[number];

export const SOURCE_KEYS = ["all", "hn", "lobsters", "devto", "github", "rss"] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];

export const SOURCE_LABELS: Record<SourceKey, string> = {
  all: "All sources",
  hn: "Hacker News",
  lobsters: "Lobsters",
  devto: "DEV.to",
  github: "GitHub Releases",
  rss: "RSS",
};

export const SINCE_KEYS = ["all", "24h", "7d", "30d"] as const;
export type SinceKey = (typeof SINCE_KEYS)[number];

export const SINCE_SECONDS: Record<SinceKey, number> = {
  all: 0,
  "24h": 86_400,
  "7d": 604_800,
  "30d": 2_592_000,
};

export const SINCE_LABELS: Record<SinceKey, string> = {
  all: "All time",
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
};

export interface NewsItem {
  /** Namespaced id: `hn:50864336`, `lobsters:dghvwf`, `devto:5198098`, `github:vercel/next.js@v16.0.0`, `rss:<host>:<hash>`. */
  id: string;
  source: SourceKey;
  title: string;
  points: number;
  /** Unit for `points` — never mixed across sources ("points" HN, "score" Lobsters, "reactions" DEV.to). Omit when source has no score. */
  scoreLabel?: string;
  author: string;
  authorUrl?: string | null;
  published: string;
  url: string | null;
  text: string | null;
  comments: number;
  /** Link to the discussion/comments page. Present for HN + Lobsters + DEV.to; absent for GitHub/RSS. */
  discussUrl?: string;
  domain?: string | null;
  /** Cover image URL when the source provides one (DEV.to). */
  image?: string | null;
  /** User tags on bookmarked snapshots (client-only; absent on live feed items). */
  tags?: string[];
}

export interface NewsComment {
  id: string;
  author: string;
  authorUrl: string | null;
  /** Same format as NewsItem.published ("YYYY-MM-DD HH:MM UTC"). */
  published: string;
  text: string;
  depth: number;
}
