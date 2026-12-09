import { describe, expect, it } from 'vitest';

import { GROK_BOT_PROMPT_MAX, grokBotPromptDeepLink } from '@/src/lib/grok-bot-link';

describe('grokBotPromptDeepLink', () => {
  it('builds the official prompt deep link with encoded text', () => {
    const href = grokBotPromptDeepLink('Write a briefing');
    expect(href).toBe(`grokbot://app/v1/prompt?text=${encodeURIComponent('Write a briefing')}`);
  });

  it('clips text to the 1000 character Grok Bot limit', () => {
    const huge = 'x'.repeat(GROK_BOT_PROMPT_MAX + 50);
    const href = grokBotPromptDeepLink(huge);
    const text = new URL(href).searchParams.get('text') ?? '';
    expect(text.length).toBe(GROK_BOT_PROMPT_MAX);
  });
});
