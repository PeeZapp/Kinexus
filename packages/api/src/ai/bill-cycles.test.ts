import { describe, expect, it } from 'vitest';

import { billCyclePrompt, billCyclesFromAi } from './bill-cycles.js';

describe('bill cycles from AI', () => {
  it('keeps only known keys and allowed cycles', () => {
    const keys = new Set(['a', 'b', 'c']);
    expect(
      billCyclesFromAi(
        {
          bills: [
            { key: 'a', cadence: 'quarterly' },
            { key: 'b', cadence: 'every so often' },
            { key: 'zzz', cadence: 'monthly' },
            { key: 'c', cadence: 'bimonthly' },
          ],
        },
        keys,
      ),
    ).toEqual([
      { key: 'a', cadence: 'quarterly' },
      { key: 'c', cadence: 'bimonthly' },
    ]);
    expect(billCyclesFromAi({}, keys)).toEqual([]);
  });

  it('names the place and the payees', () => {
    const prompt = billCyclePrompt([{ key: 'a', name: 'Thames Water' }], 'GB');
    expect(prompt).toContain('in GB');
    expect(prompt).toContain('"Thames Water"');
  });
});
