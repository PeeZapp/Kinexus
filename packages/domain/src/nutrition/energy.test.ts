import { describe, expect, it } from 'vitest';

import {
  ageYearsFromBirthday,
  buildDayEnergySnapshot,
  energyBalance,
  estimateBmr,
  estimateStepsBurn,
  estimateTdee,
  guidedGoalPresets,
  weekEnergyRollup,
} from './energy';

describe('nutrition energy', () => {
  it('estimates BMR / TDEE with metrics', () => {
    const metrics = {
      weightKg: 80,
      heightCm: 180,
      sex: 'male' as const,
      activity: 'moderate' as const,
      ageYears: 30,
    };
    const bmr = estimateBmr(metrics);
    const tdee = estimateTdee(metrics);
    expect(bmr).toBeGreaterThan(1600);
    expect(tdee).toBeGreaterThan(bmr!);
  });

  it('guides presets from TDEE and falls back without metrics', () => {
    const guided = guidedGoalPresets({
      weightKg: 70,
      heightCm: 170,
      sex: 'female',
      activity: 'light',
      ageYears: 28,
    });
    expect(guided.every((p) => p.guided)).toBe(true);
    expect(guided.find((p) => p.id === 'weight_loss')!.goals.calories).toBeLessThan(
      guided.find((p) => p.id === 'maintenance')!.goals.calories,
    );

    const fallback = guidedGoalPresets({
      weightKg: null,
      heightCm: null,
      sex: null,
      activity: 'moderate',
      ageYears: null,
    });
    expect(fallback.every((p) => !p.guided)).toBe(true);
    expect(fallback[0]!.goals.calories).toBe(2000);
  });

  it('balances energy and rolls up a week', () => {
    const balance = energyBalance({
      consumed: 2200,
      trainBurned: 300,
      stepsBurned: 200,
      goal: 2000,
    });
    expect(balance.totalBurned).toBe(500);
    expect(balance.net).toBe(1700);
    expect(balance.vsGoal).toBe(300);

    expect(estimateStepsBurn(10000, 70)).toBe(400);

    const day = buildDayEnergySnapshot({
      loggedOn: '2026-12-14',
      consumed: 1800,
      trainBurned: 200,
      steps: 5000,
      weightKg: 70,
      goal: 2000,
    });
    const week = weekEnergyRollup([day, day]);
    expect(week.averages.consumed).toBe(1800);
    expect(week.averages.steps).toBe(5000);
  });

  it('parses age from birthday', () => {
    expect(ageYearsFromBirthday('1990-01-01', new Date('2026-12-14'))).toBe(36);
    expect(ageYearsFromBirthday(null)).toBeNull();
  });
});
