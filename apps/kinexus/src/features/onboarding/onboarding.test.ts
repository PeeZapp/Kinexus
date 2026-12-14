import { describe, expect, it } from 'vitest';

import { applyAiFirst, isAiFirst } from './ai-first';
import { parseProgress } from './progress-model';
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
      sections: { ai: 'done' },
      finishedAt: null,
    });
  });
});
