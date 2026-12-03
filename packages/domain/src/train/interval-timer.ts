/**
 * Interval timer maths: one rep = `workSec` on, then `restSec` off.
 * Time is derived from wall-clock timestamps so pauses and background tabs stay accurate.
 */

export type IntervalPhase = 'work' | 'rest';

export type IntervalRun = {
  workSec: number;
  restSec: number;
  /** Reps to run before the timer finishes. */
  rounds: number;
  /** Drop the rest after the final rep (straight sets). Supersets keep it. */
  skipFinalRest: boolean;
  /** Epoch ms the run started, shifted forward by time spent paused. */
  startedAt: number;
  /** Epoch ms when paused; null while running. */
  pausedAt: number | null;
  /** Extra elapsed ms from skipping phases. */
  skippedMs: number;
};

export type IntervalPosition = {
  /** 0-based rep currently showing. */
  round: number;
  phase: IntervalPhase;
  /** Whole seconds left in this phase (ceil). */
  remainingSec: number;
  /** Length of the current phase in seconds. */
  phaseSec: number;
  /** Work periods fully finished; drives auto check-off. */
  completedWork: number;
  done: boolean;
};

function cleanSec(value: number, min: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.round(value)) : min;
}

export function startIntervalRun(input: {
  workSec: number;
  restSec: number;
  rounds: number;
  skipFinalRest: boolean;
  now: number;
}): IntervalRun {
  return {
    workSec: cleanSec(input.workSec, 1),
    restSec: cleanSec(input.restSec, 0),
    rounds: cleanSec(input.rounds, 1),
    skipFinalRest: input.skipFinalRest,
    startedAt: input.now,
    pausedAt: null,
    skippedMs: 0,
  };
}

export function intervalTotalMs(run: IntervalRun): number {
  const cycle = (run.workSec + run.restSec) * 1000;
  return run.rounds * cycle - (run.skipFinalRest ? run.restSec * 1000 : 0);
}

export function intervalElapsedMs(run: IntervalRun, now: number): number {
  const until = run.pausedAt ?? now;
  return Math.max(0, until - run.startedAt + run.skippedMs);
}

export function intervalPosition(run: IntervalRun, now: number): IntervalPosition {
  const total = intervalTotalMs(run);
  const elapsed = Math.min(intervalElapsedMs(run, now), total);
  const workMs = run.workSec * 1000;
  const cycle = workMs + run.restSec * 1000;
  const done = elapsed >= total;

  if (done) {
    const lastPhase: IntervalPhase = run.skipFinalRest || run.restSec === 0 ? 'work' : 'rest';
    return {
      round: run.rounds - 1,
      phase: lastPhase,
      remainingSec: 0,
      phaseSec: lastPhase === 'work' ? run.workSec : run.restSec,
      completedWork: run.rounds,
      done: true,
    };
  }

  const round = Math.min(run.rounds - 1, Math.floor(elapsed / cycle));
  const within = elapsed - round * cycle;
  const inWork = within < workMs;
  const phaseEnd = inWork ? workMs : cycle;
  return {
    round,
    phase: inWork ? 'work' : 'rest',
    remainingSec: Math.ceil((phaseEnd - within) / 1000),
    phaseSec: inWork ? run.workSec : run.restSec,
    completedWork: round + (inWork ? 0 : 1),
    done: false,
  };
}

export function pauseIntervalRun(run: IntervalRun, now: number): IntervalRun {
  return run.pausedAt == null ? { ...run, pausedAt: now } : run;
}

export function resumeIntervalRun(run: IntervalRun, now: number): IntervalRun {
  if (run.pausedAt == null) return run;
  return { ...run, startedAt: run.startedAt + (now - run.pausedAt), pausedAt: null };
}

/** Jump to the start of the next phase (work → rest, rest → next work). */
export function skipIntervalPhase(run: IntervalRun, now: number): IntervalRun {
  const total = intervalTotalMs(run);
  const elapsed = Math.min(intervalElapsedMs(run, now), total);
  if (elapsed >= total) return run;
  const workMs = run.workSec * 1000;
  const cycle = workMs + run.restSec * 1000;
  const round = Math.floor(elapsed / cycle);
  const within = elapsed - round * cycle;
  const boundary = Math.min(total, round * cycle + (within < workMs ? workMs : cycle));
  return { ...run, skippedMs: run.skippedMs + (boundary - elapsed) };
}
