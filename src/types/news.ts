export const FEED_KEYS = ["top", "new", "best", "ask", "show", "job"] as const;
export type FeedKey = (typeof FEED_KEYS)[number];

export interface NewsItem {
  id: number;
  title: string;
  points: number;
  author: string;
  published: string;
  url: string | null;
  text: string | null;
  comments: number;
  /** Link to the HN discussion. Always present for HN items. */
  discussUrl?: string;
  domain?: string | null;
}
