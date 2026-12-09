import { Linking, Platform } from 'react-native';

import { grokBotPromptDeepLink } from '@/src/lib/grok-bot-link';

export { GROK_BOT_PROMPT_MAX, grokBotPromptDeepLink } from '@/src/lib/grok-bot-link';

const GROK_BOT_APP = 'grokbot://';
const GROK_BOT_INSTALL = 'https://x.ai/bot';

function isPublicHttps(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && !host.endsWith('.local');
  } catch {
    return false;
  }
}

/** Prefer the API's public address, then the site the app is open on, then the store build's web URL. */
export function connectorAddress(serverUrl: string, token: string): string {
  let serverOrigin = '';
  try {
    serverOrigin = new URL(serverUrl).origin;
  } catch {
    serverOrigin = '';
  }
  const page = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '';
  const configured = (process.env.EXPO_PUBLIC_WEB_URL ?? '').replace(/\/$/, '');
  const site = [serverOrigin, page, configured].find((origin) => isPublicHttps(origin)) || serverOrigin || page || configured;
  const url = new URL('/mcp', site.endsWith('/') ? site : `${site}/`);
  url.searchParams.set('token', token);
  return url.toString();
}

export function connectorIsPublic(address: string): boolean {
  try {
    return isPublicHttps(new URL(address).origin);
  } catch {
    return false;
  }
}

export function grokBotConnectMessage(address: string): string {
  return `Add a custom MCP server called Kinexus at ${address} using streamable HTTP.`;
}

function openGrokBotHref(href: string): void {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = href;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Opens Grok Bot; when `text` is set, prefills the primary Bot's empty composer. */
export async function openGrokBot(text?: string): Promise<boolean> {
  const trimmed = text?.trim();
  const href = trimmed ? grokBotPromptDeepLink(trimmed) : GROK_BOT_APP;

  if (Platform.OS === 'web') {
    openGrokBotHref(href);
    return Boolean(trimmed);
  }
  try {
    if (await Linking.canOpenURL(href)) {
      await Linking.openURL(href);
      return Boolean(trimmed);
    }
  } catch {
    // A store build lists the grokbot scheme so this check can succeed.
  }
  if (trimmed) {
    try {
      await Linking.openURL(href);
      return true;
    } catch {
      // Fall through to install page.
    }
  }
  await Linking.openURL(GROK_BOT_INSTALL);
  return false;
}
