import type { NewsCatchupHeadline } from '../ai/summarize-news.js';
import { NEWS_CATCHUP_LIMIT, normalizeNewsCatchupHeadlines } from '../ai/summarize-news.js';

const TTL_MS = 15 * 60 * 1000;

type Entry = {
  headlines: NewsCatchupHeadline[];
  expiresAt: number;
};

const byUser = new Map<string, Entry>();

function prune(now = Date.now()): void {
  for (const [userId, entry] of byUser) {
    if (entry.expiresAt <= now) byUser.delete(userId);
  }
}

export function putNewsCatchupSelection(userId: string, raw: unknown): NewsCatchupHeadline[] {
  prune();
  const headlines = normalizeNewsCatchupHeadlines(raw).slice(0, NEWS_CATCHUP_LIMIT);
  if (headlines.length === 0) {
    byUser.delete(userId);
    return [];
  }
  byUser.set(userId, { headlines, expiresAt: Date.now() + TTL_MS });
  return headlines;
}

export function getNewsCatchupSelection(userId: string): NewsCatchupHeadline[] {
  prune();
  const entry = byUser.get(userId);
  if (!entry) return [];
  if (entry.expiresAt <= Date.now()) {
    byUser.delete(userId);
    return [];
  }
  return entry.headlines;
}

export function clearNewsCatchupSelection(userId: string): void {
  byUser.delete(userId);
}
