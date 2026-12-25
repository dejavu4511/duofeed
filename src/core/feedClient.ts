import type { Article, FeedSource, NormalizedFeedResponse } from './types';

// Configurable API base URL for Capacitor / native builds (empty = same origin in Web/PWA/Cloudflare)
const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
const FEED_FETCH_CONCURRENCY = 4;

export async function fetchSingleFeed(
  feedUrl: string,
  fresh = false,
): Promise<NormalizedFeedResponse> {
  const query = new URLSearchParams({ url: feedUrl });
  if (fresh) query.set('fresh', '1');
  const response = await fetch(`${API_BASE}/api/feed?${query.toString()}`);
  const rawText = await response.text();
  let payload: Record<string, unknown> | null = null;
  try {
    payload = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
  } catch {
    payload = null;
  }
  if (!response.ok || !payload) {
    const serverMsg =
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : `ดึงฟีดไม่สำเร็จ (HTTP ${response.status})`;
    throw new Error(serverMsg);
  }
  return payload as unknown as NormalizedFeedResponse;
}

export interface BatchFeedResult {
  articles: Article[];
  errors: Array<{ feedId: string; feedTitle: string; message: string }>;
  updatedFavicons: Record<string, string>;
}

/**
 * Fetch all subscribed feeds via individual GET /api/feed requests (with bounded concurrency).
 * Keeping 1 feed per request guarantees each Cloudflare Workers Free Tier invocation stays
 * well below the 10ms CPU cap and maximizes Cloudflare Edge Cache hit rates.
 */
export async function fetchFeedsBatch(
  feeds: FeedSource[],
  fresh = false,
): Promise<BatchFeedResult> {
  if (feeds.length === 0) {
    return { articles: [], errors: [], updatedFavicons: {} };
  }

  const articles: Article[] = [];
  const errors: Array<{ feedId: string; feedTitle: string; message: string }> = [];
  const updatedFavicons: Record<string, string> = {};

  let cursor = 0;

  async function worker() {
    while (cursor < feeds.length) {
      const feed = feeds[cursor++];
      if (!feed) break;
      try {
        const data = await fetchSingleFeed(feed.feedUrl, fresh);
        if (data.favicon && !feed.favicon) {
          updatedFavicons[feed.id] = data.favicon;
        }
        for (const item of data.items) {
          articles.push({
            id: `${feed.id}::${item.id}`,
            feedId: feed.id,
            feedTitle: feed.title || data.title,
            feedFavicon: feed.favicon || data.favicon,
            folder: feed.folder,
            title: item.title,
            link: item.link,
            author: item.author,
            publishedAt: item.publishedAt,
            summary: item.summary,
            contentHtml: item.contentHtml,
            imageUrl: item.imageUrl,
            categories: item.categories,
          });
        }
      } catch (err) {
        errors.push({
          feedId: feed.id,
          feedTitle: feed.title,
          message: err instanceof Error ? err.message : 'ไม่สามารถโหลดฟีดนี้ได้',
        });
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(FEED_FETCH_CONCURRENCY, feeds.length) },
    () => worker(),
  );
  await Promise.all(workers);

  articles.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  return { articles, errors, updatedFavicons };
}

export function formatRelativeTimeThai(isoDate: string): string {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return '';
  const diffSec = Math.round((timestamp - Date.now()) / 1000);
  const absSec = Math.abs(diffSec);

  try {
    const rtf = new Intl.RelativeTimeFormat('th', { numeric: 'auto', style: 'short' });
    if (absSec < 60) return 'เมื่อสักครู่';
    if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (absSec < 86400 * 7) return rtf.format(Math.round(diffSec / 86400), 'day');
  } catch {
    // Fallback below
  }

  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  }).format(new Date(timestamp));
}

export function estimateReadingMinutes(htmlOrText: string): number {
  const text = htmlOrText.replace(/<[^>]+>/g, ' ').trim();
  if (!text) return 1;
  const hasThai = /[\u0E00-\u0E7F]/.test(text);
  const minutes = hasThai
    ? Math.ceil(text.length / 850)
    : Math.ceil(text.split(/\s+/).length / 220);
  return Math.max(1, minutes);
}
