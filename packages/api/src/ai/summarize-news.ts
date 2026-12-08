import { parseJsonObject } from '../recipe-draft.js';
import { completeResolved, type ResolvedAiClient } from './resolve.js';
import type { AiDraftResult } from './extract.js';

export const NEWS_CATCHUP_LIMIT = 12;

export type NewsCatchupHeadline = {
  title: string;
  url: string;
  source: string;
  publishedAt?: string | null;
};

export type NewsCatchupArticle = {
  title: string;
  url: string;
  source: string;
  summary: string;
};

const NEWS_JSON_SCHEMA = `Return ONLY a valid JSON object:
{
  "articles": [
    {
      "title": string,
      "url": string,
      "source": string,
      "summary": string
    }
  ]
}

Rules:
- One entry per input article, same order as the input list.
- summary: one paragraph that summarises the article’s substance (not just the headline). Use web search or the URL when available.
- Keep title, url, and source matching the input item.
- Return ONLY the JSON. No markdown fences, no explanation.`;

export function normalizeNewsCatchupHeadlines(raw: unknown): NewsCatchupHeadline[] {
  if (!Array.isArray(raw)) return [];
  const out: NewsCatchupHeadline[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    const url = typeof row.url === 'string' ? row.url.trim() : '';
    const source = typeof row.source === 'string' ? row.source.trim() : '';
    if (!title || !/^https?:\/\//i.test(url)) continue;
    const key = url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title,
      url,
      source: source || 'Unknown',
      publishedAt: typeof row.publishedAt === 'string' ? row.publishedAt : null,
    });
    if (out.length >= NEWS_CATCHUP_LIMIT) break;
  }
  return out;
}

function articlesFromAi(
  parsed: Record<string, unknown>,
  input: readonly NewsCatchupHeadline[],
): NewsCatchupArticle[] {
  const rows = Array.isArray(parsed.articles) ? parsed.articles : [];
  const byUrl = new Map<string, NewsCatchupHeadline>();
  for (const item of input) byUrl.set(item.url.toLowerCase(), item);

  const out: NewsCatchupArticle[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const fallback = input[i]!;
    const row = rows[i] && typeof rows[i] === 'object' ? (rows[i] as Record<string, unknown>) : null;
    const summary =
      row && typeof row.summary === 'string' ? row.summary.trim().replace(/\s+/g, ' ') : '';
    const url =
      row && typeof row.url === 'string' && /^https?:\/\//i.test(row.url.trim())
        ? row.url.trim()
        : fallback.url;
    const matched = byUrl.get(url.toLowerCase()) ?? fallback;
    out.push({
      title: matched.title,
      url: matched.url,
      source: matched.source,
      summary:
        summary ||
        `${matched.title} — open the link for the full story from ${matched.source}.`,
    });
  }
  return out;
}

export async function summarizeNewsArticles(
  resolved: ResolvedAiClient,
  headlines: readonly NewsCatchupHeadline[],
): Promise<AiDraftResult<NewsCatchupArticle[]>> {
  const list = headlines
    .map(
      (item, index) =>
        `${index + 1}. ${item.title}\n   Source: ${item.source}\n   URL: ${item.url}${
          item.publishedAt ? `\n   Published: ${item.publishedAt}` : ''
        }`,
    )
    .join('\n\n');

  const out = await completeResolved(resolved, {
    json: true,
    prompt: `You write short news catch-up briefings for a household app.

For each article below, write one paragraph that summarises what the piece is about. Do not return a bare list of headlines. Prefer facts from the article page or reliable coverage of the same story.

${NEWS_JSON_SCHEMA}

Articles:
${list}`,
  });

  return {
    value: articlesFromAi(parseJsonObject(out.text), headlines),
    provider: out.provider,
    resultsMayVary: out.resultsMayVary,
  };
}

/** Shared prompt text for Claude / ChatGPT / Grok / Bot handoff. */
export function buildNewsCatchupPrompt(headlines: readonly NewsCatchupHeadline[]): string {
  const list = headlines
    .map(
      (item, index) =>
        `${index + 1}. ${item.title}\n   Source: ${item.source}\n   URL: ${item.url}`,
    )
    .join('\n\n');

  return [
    'Please write a news catch-up briefing for these articles I selected in Kinexus.',
    '',
    'For EACH article:',
    '- Write one paragraph that summarises the story (not just the headline).',
    '- End that paragraph with the article URL on its own so I can click through and read the full piece.',
    '- Use web search or open the URL if you need more than the title.',
    '',
    'Do not return a list of headlines only. Keep the same order as below.',
    '',
    'If you are connected to Kinexus MCP, you can also call get_news_catchup to load this same selection.',
    '',
    'Articles:',
    list,
  ].join('\n');
}
