import type { FeedKey, NewsItem, SinceKey, SourceKey } from "@/types/news";

const TIMEOUT_MS = 15_000;

export async function fetchNews(feed: FeedKey = "top", query = "", source: SourceKey = "hn", page = 1, since: SinceKey = "all"): Promise<NewsItem[]> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), TIMEOUT_MS);

  const params = new URLSearchParams({ source, feed });
  if (query.trim()) params.set("q", query.trim());
  if (page > 1) params.set("page", String(page));
  if (since !== "all") params.set("since", since);

  try {
    const res = await fetch(`/api/news?${params}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`API error: ${res.status}`);
    return res.json();
  } finally {
    clearTimeout(id);
  }
}
