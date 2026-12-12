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
