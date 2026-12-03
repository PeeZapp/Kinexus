import { describe, expect, it } from 'vitest';

import {
  bestForTime,
  clockElapsedSec,
  forTimeResult,
  forTimeRound,
  formatElapsed,
  parseElapsed,
  pauseClock,
  resumeClock,
  startClock,
  workoutFormatFrom,
  type SessionClock,
} from './session-clock';

const idle: SessionClock = { startedAt: null, pausedAt: null, pausedMs: 0 };

describe('session clock', () => {
  it('reads zero before start', () => {
    expect(clockElapsedSec(idle, 10_000)).toBe(0);
  });

  it('excludes paused time', () => {
    let clock = startClock(idle, 0);
    clock = pauseClock(clock, 60_000);
    expect(clockElapsedSec(clock, 500_000)).toBe(60);
    clock = resumeClock(clock, 120_000);
    expect(clockElapsedSec(clock, 150_000)).toBe(90);
  });

  it('ignores double pause / resume', () => {
    let clock = startClock(idle, 0);
    clock = pauseClock(clock, 10_000);
    expect(pauseClock(clock, 20_000)).toBe(clock);
    clock = resumeClock(clock, 30_000);
    expect(resumeClock(clock, 40_000)).toBe(clock);
    expect(clock.pausedMs).toBe(20_000);
  });

  it('does not restart a started clock', () => {
    const clock = startClock(idle, 5_000);
    expect(startClock(clock, 9_000)).toBe(clock);
  });
});

describe('format / parse', () => {
  it('formats', () => {
    expect(formatElapsed(5)).toBe('0:05');
    expect(formatElapsed(754)).toBe('12:34');
    expect(formatElapsed(3723)).toBe('1:02:03');
  });

  it('parses', () => {
    expect(parseElapsed('12:34')).toBe(754);
    expect(parseElapsed('1:02:03')).toBe(3723);
    expect(parseElapsed('45')).toBe(2700);
    expect(parseElapsed('1:75')).toBeNull();
    expect(parseElapsed('abc')).toBeNull();
    expect(parseElapsed('')).toBeNull();
  });
});

describe('for time', () => {
  it('clamps to the cap when unfinished', () => {
    expect(forTimeResult(700, 600, false)).toEqual({ sec: 600, capped: true });
    expect(forTimeResult(540, 600, true)).toEqual({ sec: 540, capped: false });
    expect(forTimeResult(540, null, false)).toEqual({ sec: 540, capped: false });
  });

  it('tracks the current round', () => {
    expect(forTimeRound([0, 0], 3)).toBe(1);
    expect(forTimeRound([2, 1], 3)).toBe(2);
    expect(forTimeRound([3, 3], 3)).toBe(3);
  });

  it('picks the fastest uncapped result', () => {
    const best = bestForTime([
      { id: 'a', activeSec: 500, capped: false, format: 'for_time' as const },
      { id: 'b', activeSec: 300, capped: true, format: 'for_time' as const },
      { id: 'c', activeSec: 420, capped: false, format: 'for_time' as const },
      { id: 'd', activeSec: 100, capped: false, format: 'standard' as const },
    ]);
    expect(best?.id).toBe('c');
  });

  it('normalises format', () => {
    expect(workoutFormatFrom('for_time')).toBe('for_time');
    expect(workoutFormatFrom(null)).toBe('standard');
  });
});
