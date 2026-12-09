/** Grok Bot prompt deep links accept at most 1,000 characters of `text`. */
export const GROK_BOT_PROMPT_MAX = 1000;

/** Prefill link for an empty Grok Bot composer (docs: grokbot://app/v1/prompt?text=). */
export function grokBotPromptDeepLink(text: string): string {
  const clipped = text.trim().slice(0, GROK_BOT_PROMPT_MAX);
  return `grokbot://app/v1/prompt?text=${encodeURIComponent(clipped)}`;
}
