import { describe, expect, it } from 'vitest';

import { dayMacroProgress, normalizeMacros, pctOfGoal, sumFoodLogMacros } from './totals';

describe('nutrition totals', () => {
  it('sums and remains against goals', () => {
    const totals = sumFoodLogMacros([
      { calories: 400, protein: 30, carbs: 40, fat: 10 },
      { calories: 600, protein: 20, carbs: 60, fat: 20 },
    ]);
    expect(totals).toEqual({ calories: 1000, protein: 50, carbs: 100, fat: 30 });

    const progress = dayMacroProgress({
      entries: [
        { calories: 400, protein: 30, carbs: 40, fat: 10 },
        { calories: 600, protein: 20, carbs: 60, fat: 20 },
      ],
      goals: { calories: 2000, protein: 120, carbs: 250, fat: 65 },
      burnedCalories: 250,
    });
    expect(progress.remaining.calories).toBe(1000);
    expect(progress.burnedCalories).toBe(250);
  });

  it('clamps macros and pct', () => {
    expect(normalizeMacros({ calories: -10, protein: 12.6, carbs: NaN, fat: 99999 })).toEqual({
      calories: 0,
      protein: 13,
      carbs: 0,
      fat: 20000,
    });
    expect(pctOfGoal(50, 100)).toBe(50);
    expect(pctOfGoal(200, 100)).toBe(100);
  });
});
