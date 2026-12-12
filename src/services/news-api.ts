import type { FeedKey, NewsItem } from "@/types/news";

const TIMEOUT_MS = 15_000;

export async function fetchNews(feed: FeedKey = "top", query = ""): Promise<NewsItem[]> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), TIMEOUT_MS);

  const params = new URLSearchParams({ feed });
  if (query.trim()) params.set("q", query.trim());

  try {
    const res = await fetch(`/api/news?${params}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`API error: ${res.status}`);
    return res.json();
  } finally {
    clearTimeout(id);
  }
}
