import { describe, expect, it } from 'vitest';

import {
  buildNewsCatchupPrompt,
  normalizeNewsCatchupHeadlines,
  NEWS_CATCHUP_LIMIT,
} from './summarize-news.js';
import { getNewsCatchupSelection, putNewsCatchupSelection } from '../overview/news-catchup-store.js';

describe('normalizeNewsCatchupHeadlines', () => {
  it('keeps valid unique urls and caps the list', () => {
    const raw = Array.from({ length: NEWS_CATCHUP_LIMIT + 3 }, (_, i) => ({
      title: `Story ${i}`,
      url: `https://example.com/${i}`,
      source: 'Wire',
    }));
    const out = normalizeNewsCatchupHeadlines(raw);
    expect(out).toHaveLength(NEWS_CATCHUP_LIMIT);
    expect(out[0]?.title).toBe('Story 0');
  });

  it('drops bad urls and duplicates', () => {
    const out = normalizeNewsCatchupHeadlines([
      { title: 'A', url: 'not-a-url', source: 'X' },
      { title: 'B', url: 'https://example.com/b', source: 'Y' },
      { title: 'B2', url: 'https://example.com/b', source: 'Y' },
    ]);
    expect(out).toEqual([{ title: 'B', url: 'https://example.com/b', source: 'Y', publishedAt: null }]);
  });
});

describe('buildNewsCatchupPrompt', () => {
  it('asks for paragraphs with links', () => {
    const prompt = buildNewsCatchupPrompt([
      { title: 'Markets jump', url: 'https://example.com/markets', source: 'FT' },
    ]);
    expect(prompt).toContain('one paragraph');
    expect(prompt).toContain('https://example.com/markets');
    expect(prompt).toContain('get_news_catchup');
  });
});

describe('news catchup store', () => {
  it('stores and returns selection for a user', () => {
    const headlines = putNewsCatchupSelection('user-1', [
      { title: 'Hello', url: 'https://example.com/hello', source: 'Wire' },
    ]);
    expect(headlines).toHaveLength(1);
    expect(getNewsCatchupSelection('user-1')).toEqual(headlines);
    expect(getNewsCatchupSelection('other')).toEqual([]);
  });
});
