import { describe, expect, it } from 'vitest';

import { findStepDurations, formatStepDuration } from './step-durations';

describe('findStepDurations', () => {
  it('detects simple minute phrases', () => {
    const matches = findStepDurations('Simmer for 10 minutes until thick.');
    expect(matches).toEqual([
      { start: 11, end: 21, text: '10 minutes', seconds: 600 },
    ]);
  });

  it('detects abbreviations and seconds', () => {
    expect(findStepDurations('Rest 30 secs')[0]?.seconds).toBe(30);
    expect(findStepDurations('Bake 45 min')[0]?.seconds).toBe(2700);
    expect(findStepDurations('Proof 2h')[0]?.seconds).toBe(7200);
  });

  it('uses the first value in a range', () => {
    const matches = findStepDurations('Cook 10-15 minutes.');
    expect(matches[0]?.seconds).toBe(600);
    expect(matches[0]?.text).toBe('10-15 minutes');
  });

  it('parses compound hour + minute', () => {
    const matches = findStepDurations('Braise for 1 hour 30 minutes.');
    expect(matches[0]?.seconds).toBe(5400);
  });

  it('parses an hour / a minute', () => {
    expect(findStepDurations('Marinate an hour')[0]?.seconds).toBe(3600);
    expect(findStepDurations('Wait a minute')[0]?.seconds).toBe(60);
    expect(findStepDurations('Rest a half hour')[0]?.seconds).toBe(1800);
  });

  it('finds multiple durations in one step', () => {
    const matches = findStepDurations('Boil 8 minutes, then rest 2 minutes.');
    expect(matches.map((m) => m.seconds)).toEqual([480, 120]);
  });

  it('does not treat ingredient amounts as timers', () => {
    expect(findStepDurations('Add 2 cups flour and 1 tbsp oil.')).toEqual([]);
  });
});

describe('formatStepDuration', () => {
  it('formats common values', () => {
    expect(formatStepDuration(45)).toBe('45 sec');
    expect(formatStepDuration(600)).toBe('10 min');
    expect(formatStepDuration(3600)).toBe('1 hr');
    expect(formatStepDuration(5400)).toBe('1 hr 30 min');
  });
});
