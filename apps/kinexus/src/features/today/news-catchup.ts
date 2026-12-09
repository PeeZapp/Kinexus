import { Linking } from 'react-native';
import type { NewsHeadline } from '@kinexus/domain';

import {
  aiChatPlatformById,
  chatOpenUrlForPlatform,
  type AiChatPlatformId,
} from '@/src/features/connectors/platforms';
import { listMcpConnections } from '@/src/features/connectors/connections-api';
import { GROK_BOT_PROMPT_MAX, openGrokBot } from '@/src/lib/grok-connect';
import { listGroceryConnectors } from '@/src/lib/meals-api';
import { supabase } from '@/src/lib/supabase';
import type { AiStatus } from '@/src/lib/ai-status';
import { isOverviewApiConfigured } from '@/src/features/today/api';

export const NEWS_CATCHUP_LIMIT = 12;

export type NewsCatchupArticle = {
  title: string;
  url: string;
  source: string;
  summary: string;
};

export type NewsCatchupDestination =
  | { kind: 'in_app'; label: string }
  | { kind: 'chat'; platformId: AiChatPlatformId; label: string }
  | { kind: 'grok_bot'; label: string };

function configuredUrl(): string {
  return process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';
}

async function authHeader(): Promise<Record<string, string>> {
  if (!supabase) throw new Error('Sign in required');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Sign in required');
  return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
}

export function headlineKey(headline: NewsHeadline): string {
  return headline.url;
}

/** Household key, or project/platform keys when the household has none (same fallback as recipes). */
export function inAppNewsReady(status: AiStatus | null): boolean {
  if (!status || status.blocked) return false;
  if (status.hasKey && status.keySource === 'household') return true;
  return status.keySource === 'platform';
}

export function householdKeyReady(status: AiStatus | null): boolean {
  return Boolean(status?.hasKey && status.keySource === 'household' && !status.blocked);
}

export async function loadNewsCatchupDestinations(input: {
  householdId: string | null | undefined;
  aiStatus: AiStatus | null;
}): Promise<NewsCatchupDestination[]> {
  const destinations: NewsCatchupDestination[] = [];

  if (inAppNewsReady(input.aiStatus)) {
    destinations.push({
      kind: 'in_app',
      label: householdKeyReady(input.aiStatus) ? 'In app (your AI key)' : 'In app',
    });
  }

  try {
    const connections = await listMcpConnections();
    const seen = new Set<string>();
    for (const row of connections) {
      const platform = aiChatPlatformById(row.platform);
      if (!platform || seen.has(platform.id)) continue;
      seen.add(platform.id);
      destinations.push({ kind: 'chat', platformId: platform.id, label: platform.name });
    }
  } catch {
    // Destinations stay whatever we already have.
  }

  if (input.householdId) {
    try {
      const { connectors } = await listGroceryConnectors(input.householdId);
      const active = connectors.some((row) => !row.revokedAt);
      if (active) destinations.push({ kind: 'grok_bot', label: 'Grok Bot' });
    } catch {
      // ignore
    }
  }

  return destinations;
}

export function buildNewsCatchupPrompt(headlines: readonly NewsHeadline[]): string {
  const list = headlines
    .map((item, index) => `${index + 1}. ${item.title}\n   Source: ${item.source}\n   URL: ${item.url}`)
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

/**
 * Compact single-line-friendly prompt for Grok Bot's 1,000-char deep link.
 * Full prompt stays on the clipboard for paste if anything was clipped.
 */
export function buildGrokBotNewsCatchupPrompt(headlines: readonly NewsHeadline[]): string {
  const header =
    'Write a news catch-up briefing. For each article: one summary paragraph ending with its URL. Use web search if needed. Keep this order:';
  const parts: string[] = [header];
  let used = header.length;
  for (let i = 0; i < headlines.length; i++) {
    const item = headlines[i]!;
    const chunk = ` ${i + 1}. ${item.title} ${item.url}`;
    if (used + chunk.length > GROK_BOT_PROMPT_MAX) break;
    parts.push(chunk);
    used += chunk.length;
  }
  return parts.join('').slice(0, GROK_BOT_PROMPT_MAX);
}

export async function stashNewsCatchup(headlines: readonly NewsHeadline[]): Promise<void> {
  if (!isOverviewApiConfigured()) return;
  const res = await fetch(`${configuredUrl()}/overview/news/catchup`, {
    method: 'POST',
    headers: await authHeader(),
    body: JSON.stringify({
      headlines: headlines.map((item) => ({
        title: item.title,
        url: item.url,
        source: item.source,
        publishedAt: item.publishedAt,
      })),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
}

export async function summarizeNewsInApp(input: {
  householdId: string;
  headlines: readonly NewsHeadline[];
}): Promise<{ articles: NewsCatchupArticle[]; provider: string }> {
  if (!isOverviewApiConfigured()) {
    throw new Error('Today’s feeds need the API. Set EXPO_PUBLIC_API_URL and run the API server.');
  }
  const res = await fetch(`${configuredUrl()}/ai`, {
    method: 'POST',
    headers: await authHeader(),
    body: JSON.stringify({
      task: 'summarize_news',
      householdId: input.householdId,
      headlines: input.headlines.map((item) => ({
        title: item.title,
        url: item.url,
        source: item.source,
        publishedAt: item.publishedAt,
      })),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    articles?: NewsCatchupArticle[];
    provider?: string;
    error?: string;
  };
  if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
  if (!body.articles?.length) throw new Error('Could not build that report.');
  return { articles: body.articles, provider: body.provider ?? 'ai' };
}

export async function openNewsCatchupDestination(
  destination: NewsCatchupDestination,
  prompt?: string,
): Promise<{ openedWithPrompt: boolean }> {
  if (destination.kind === 'in_app') return { openedWithPrompt: false };
  if (destination.kind === 'grok_bot') {
    const openedWithPrompt = await openGrokBot(prompt?.trim() || undefined);
    return { openedWithPrompt };
  }
  const platform = aiChatPlatformById(destination.platformId);
  if (!platform) return { openedWithPrompt: false };
  const url = chatOpenUrlForPlatform(platform, prompt);
  await Linking.openURL(url);
  const openedWithPrompt = Boolean(prompt?.trim()) && url.includes('q=');
  return { openedWithPrompt };
}
