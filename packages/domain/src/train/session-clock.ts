/**
 * Workout session clock: elapsed active time from wall-clock timestamps so pauses,
 * background tabs and app restarts stay accurate. Also For Time (CrossFit-style) helpers.
 */

export const WORKOUT_FORMATS = ['standard', 'for_time'] as const;
export type WorkoutFormat = (typeof WORKOUT_FORMATS)[number];

export function workoutFormatFrom(value: string | null | undefined): WorkoutFormat {
  return value === 'for_time' ? 'for_time' : 'standard';
}

export type SessionClock = {
  /** Epoch ms the clock started; null when not started yet (For Time before GO). */
  startedAt: number | null;
  /** Epoch ms when paused; null while running. */
  pausedAt: number | null;
  /** Total ms spent paused before the current pause. */
  pausedMs: number;
};

export function clockRunning(clock: SessionClock): boolean {
  return clock.startedAt != null && clock.pausedAt == null;
}

/** Active (unpaused) ms on the clock at `now`. */
export function clockElapsedMs(clock: SessionClock, now: number): number {
  if (clock.startedAt == null) return 0;
  const end = clock.pausedAt ?? now;
  return Math.max(0, end - clock.startedAt - Math.max(0, clock.pausedMs));
}

export function clockElapsedSec(clock: SessionClock, now: number): number {
  return Math.floor(clockElapsedMs(clock, now) / 1000);
}

export function startClock(clock: SessionClock, now: number): SessionClock {
  if (clock.startedAt != null) return clock;
  return { startedAt: now, pausedAt: null, pausedMs: 0 };
}

export function pauseClock(clock: SessionClock, now: number): SessionClock {
  if (clock.startedAt == null || clock.pausedAt != null) return clock;
  return { ...clock, pausedAt: Math.max(now, clock.startedAt) };
}

export function resumeClock(clock: SessionClock, now: number): SessionClock {
  if (clock.startedAt == null || clock.pausedAt == null) return clock;
  return { ...clock, pausedAt: null, pausedMs: clock.pausedMs + Math.max(0, now - clock.pausedAt) };
}

/** "4:05", "12:34", "1:02:03". */
export function formatElapsed(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${ss}`;
  return `${m}:${ss}`;
}

/** Parse "mm:ss", "h:mm:ss" or plain minutes ("45") into seconds. Null when invalid. */
export function parseElapsed(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(':');
  if (parts.length > 3 || parts.some((part) => !/^\d+$/.test(part))) return null;
  const nums = parts.map((part) => Number.parseInt(part, 10));
  let sec: number;
  if (nums.length === 1) sec = (nums[0] ?? 0) * 60;
  else if (nums.length === 2) {
    if ((nums[1] ?? 0) >= 60) return null;
    sec = (nums[0] ?? 0) * 60 + (nums[1] ?? 0);
  } else {
    if ((nums[1] ?? 0) >= 60 || (nums[2] ?? 0) >= 60) return null;
    sec = (nums[0] ?? 0) * 3600 + (nums[1] ?? 0) * 60 + (nums[2] ?? 0);
  }
  return sec <= 86400 ? sec : null;
}

/** Final For Time result: clamps to the cap and flags it. */
export function forTimeResult(
  activeSec: number,
  capSec: number | null,
  allDone: boolean,
): { sec: number; capped: boolean } {
  const sec = Math.max(0, Math.floor(activeSec));
  if (capSec != null && capSec > 0 && sec >= capSec) return { sec: capSec, capped: !allDone || sec > capSec };
  return { sec, capped: false };
}

/** Current round (1-based) given done flags per exercise, each exercise having `rounds` sets. */
export function forTimeRound(doneCounts: number[], rounds: number): number {
  if (doneCounts.length === 0 || rounds <= 0) return 1;
  const completeRounds = Math.min(...doneCounts.map((count) => Math.max(0, count)));
  return Math.min(rounds, completeRounds + 1);
}

export type TimedResult = { id: string; activeSec: number | null; capped: boolean; format: WorkoutFormat };

/** Fastest uncapped For Time result, or null. */
export function bestForTime<T extends TimedResult>(results: T[]): T | null {
  let best: T | null = null;
  for (const result of results) {
    if (result.format !== 'for_time' || result.capped || result.activeSec == null || result.activeSec <= 0) continue;
    if (!best || (best.activeSec ?? Infinity) > result.activeSec) best = result;
  }
  return best;
}
