import { describe, expect, it } from 'vitest';

import {
  intervalPosition,
  intervalTotalMs,
  pauseIntervalRun,
  resumeIntervalRun,
  skipIntervalPhase,
  startIntervalRun,
} from './interval-timer';

const base = (overrides: Partial<Parameters<typeof startIntervalRun>[0]> = {}) =>
  startIntervalRun({ workSec: 30, restSec: 30, rounds: 3, skipFinalRest: true, now: 0, ...overrides });

describe('interval timer', () => {
  it('drops the final rest for straight sets', () => {
    expect(intervalTotalMs(base())).toBe((3 * 60 - 30) * 1000);
    expect(intervalTotalMs(base({ skipFinalRest: false, rounds: 1 }))).toBe(60_000);
  });

  it('walks work → rest → work and counts finished work', () => {
    const run = base();
    expect(intervalPosition(run, 0)).toMatchObject({ round: 0, phase: 'work', remainingSec: 30, completedWork: 0 });
    expect(intervalPosition(run, 29_100)).toMatchObject({ phase: 'work', remainingSec: 1, completedWork: 0 });
    expect(intervalPosition(run, 30_000)).toMatchObject({ round: 0, phase: 'rest', remainingSec: 30, completedWork: 1 });
    expect(intervalPosition(run, 60_000)).toMatchObject({ round: 1, phase: 'work', completedWork: 1 });
    expect(intervalPosition(run, 150_000)).toMatchObject({ done: true, completedWork: 3, remainingSec: 0 });
  });

  it('superset rep runs work then rest before finishing', () => {
    const run = base({ rounds: 1, skipFinalRest: false, restSec: 20 });
    expect(intervalPosition(run, 31_000)).toMatchObject({ phase: 'rest', completedWork: 1, done: false });
    expect(intervalPosition(run, 50_000).done).toBe(true);
  });

  it('pause freezes time and resume shifts the start', () => {
    let run = pauseIntervalRun(base(), 10_000);
    expect(intervalPosition(run, 50_000).remainingSec).toBe(20);
    run = resumeIntervalRun(run, 50_000);
    expect(intervalPosition(run, 55_000)).toMatchObject({ phase: 'work', remainingSec: 15 });
  });

  it('skip jumps to the next phase boundary', () => {
    let run = skipIntervalPhase(base(), 5_000);
    expect(intervalPosition(run, 5_000)).toMatchObject({ phase: 'rest', remainingSec: 30, completedWork: 1 });
    run = skipIntervalPhase(run, 5_000);
    expect(intervalPosition(run, 5_000)).toMatchObject({ round: 1, phase: 'work', remainingSec: 30 });
  });

  it('zero rest goes straight to the next rep', () => {
    const run = base({ restSec: 0 });
    expect(intervalPosition(run, 30_000)).toMatchObject({ round: 1, phase: 'work', completedWork: 1 });
    expect(intervalPosition(run, 90_000)).toMatchObject({ done: true, phase: 'work' });
  });
});
