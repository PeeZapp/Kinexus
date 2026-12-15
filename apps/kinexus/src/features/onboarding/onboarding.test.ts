import { describe, expect, it } from 'vitest';

import { applyAiFirst, isAiFirst } from './ai-first';
import { mergeLocalProgress, parseProgress, shouldNudge } from './progress-model';
import { sectionsFor } from './sections';

describe('sectionsFor', () => {
  it('skips shared steps for joining adults', () => {
    const keys = sectionsFor({ role: 'adult', enabledKeys: ['meals', 'finances', 'train'], hasHousehold: true }).map(
      (s) => s.key,
    );
    expect(keys).not.toContain('meals');
    expect(keys).not.toContain('money');
    expect(keys).not.toContain('household');
    expect(keys).toContain('train');
  });

  it('shows shared steps to owners for enabled modules only', () => {
    const keys = sectionsFor({ role: 'owner', enabledKeys: ['meals'], hasHousehold: true }).map((s) => s.key);
    expect(keys).toContain('meals');
    expect(keys).toContain('household');
    expect(keys).not.toContain('money');
    expect(keys).not.toContain('train');
  });

  it('only shows the basics before a household exists', () => {
    const keys = sectionsFor({ role: null, enabledKeys: ['meals'], hasHousehold: false }).map((s) => s.key);
    expect(keys).toEqual(['welcome', 'modules', 'ai']);
  });
});

describe('ai-first', () => {
  it('round-trips without losing other page choices', () => {
    const start = { meals: ['plan', 'shopping', 'generate', 'pantry'] };
    const on = applyAiFirst(start, true);
    expect(on.meals).toEqual(['plan', 'shopping']);
    expect(isAiFirst(on)).toBe(true);
    const off = applyAiFirst(on, false);
    expect(off.meals).toEqual(['plan', 'generate', 'shopping', 'pantry']);
    expect(isAiFirst(off)).toBe(false);
  });
});

describe('parseProgress', () => {
  it('drops unknown statuses', () => {
    expect(parseProgress({ sections: { ai: 'done', x: 'nope' }, finishedAt: 5 })).toEqual({
      choice: null,
      sections: { ai: 'done' },
      finishedAt: null,
      dismissed: [],
    });
  });

  it('treats a missing row as never asked', () => {
    expect(parseProgress(null).choice).toBeNull();
    expect(parseProgress({ choice: 'existing' }).choice).toBe('existing');
  });
});

describe('mergeLocalProgress', () => {
  it('keeps server statuses over local ones', () => {
    const server = parseProgress({ choice: 'existing', sections: { ai: 'skipped' } });
    const local = parseProgress({ sections: { ai: 'done', train: 'done' }, finishedAt: '2026-12-01' });
    const merged = mergeLocalProgress(server, local);
    expect(merged.sections).toEqual({ ai: 'skipped', train: 'done' });
    expect(merged.choice).toBe('existing');
    expect(merged.finishedAt).toBe('2026-12-01');
  });
});

describe('shouldNudge', () => {
  it('never nudges pre-wizard accounts or unanswered prompts', () => {
    expect(shouldNudge(parseProgress({ choice: 'existing' }), 'train')).toBe(false);
    expect(shouldNudge(parseProgress({}), 'train')).toBe(false);
  });

  it('nudges skipped sections until done or dismissed', () => {
    expect(shouldNudge(parseProgress({ choice: 'skipped' }), 'train')).toBe(true);
    expect(shouldNudge(parseProgress({ choice: 'wizard', sections: { train: 'skipped' } }), 'train')).toBe(true);
    expect(shouldNudge(parseProgress({ choice: 'wizard', sections: { train: 'done' } }), 'train')).toBe(false);
    expect(shouldNudge(parseProgress({ choice: 'skipped', dismissed: ['train'] }), 'train')).toBe(false);
  });
});
