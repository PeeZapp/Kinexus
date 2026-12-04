import { roundMoney } from '../stash/money';
import { REPEAT_CYCLES, type RepeatCycle } from './types';

export { REPEAT_CYCLES };
export type { RepeatCycle };

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const REPEAT_CYCLE_LABELS: Record<RepeatCycle, string> = {
  weekly: 'Weekly',
  fortnightly: 'Fortnightly',
  four_weekly: 'Every 4 weeks',
  semi_monthly: 'Twice a month',
  monthly: 'Monthly',
};

const STEP_DAYS: Partial<Record<RepeatCycle, number>> = { weekly: 7, fortnightly: 14, four_weekly: 28 };

const PER_YEAR: Record<RepeatCycle, number> = {
  weekly: 52,
  fortnightly: 26,
  four_weekly: 13,
  semi_monthly: 24,
  monthly: 12,
};

export function isRepeatCycle(value: unknown): value is RepeatCycle {
  return typeof value === 'string' && (REPEAT_CYCLES as readonly string[]).includes(value);
}

export function normalizeRepeatCycle(value: unknown): RepeatCycle | null {
  return isRepeatCycle(value) ? value : null;
}

export function repeatCycleLabel(cycle: RepeatCycle): string {
  return REPEAT_CYCLE_LABELS[cycle];
}

export function repeatsPerYear(cycle: RepeatCycle): number {
  return PER_YEAR[cycle];
}

/** Average per calendar month for an amount that repeats on this cycle. */
export function repeatMonthlyAverage(amount: number, cycle: RepeatCycle): number {
  return roundMoney((Math.max(0, amount) * PER_YEAR[cycle]) / 12);
}

function toDay(iso: string): number | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const back = new Date(ms).toISOString().slice(0, 10);
  return back === iso ? Math.round(ms / DAY_MS) : null;
}

function fromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function isoOf(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Days of the month a semi-monthly cycle lands on, given the anchor's day of month. */
function semiMonthlyDays(anchorDay: number, monthLength: number): number[] {
  const first = anchorDay > 15 ? anchorDay - 15 : anchorDay;
  const second = Math.min(first + 15, monthLength);
  return [...new Set([Math.min(first, monthLength), second])].sort((a, b) => a - b);
}

/**
 * Every date in the month (monthStart = YYYY-MM-01) the cycle falls on.
 * The anchor is any one known date (e.g. a payday); dates before and after it both count.
 */
export function repeatDatesInMonth(cycle: RepeatCycle, anchorDate: string, monthStart: string): string[] {
  const anchor = toDay(anchorDate);
  const start = toDay(monthStart);
  if (anchor == null || start == null) return [];
  const startDate = new Date(start * DAY_MS);
  const year = startDate.getUTCFullYear();
  const monthIndex = startDate.getUTCMonth();
  const length = daysInMonth(year, monthIndex);
  const end = start + length - 1;
  const step = STEP_DAYS[cycle];
  if (step) {
    const k = Math.ceil((start - anchor) / step);
    const out: string[] = [];
    for (let day = anchor + k * step; day <= end; day += step) out.push(fromDay(day));
    return out;
  }
  const anchorDay = new Date(anchor * DAY_MS).getUTCDate();
  if (cycle === 'monthly') return [isoOf(year, monthIndex, Math.min(anchorDay, length))];
  return semiMonthlyDays(anchorDay, length).map((day) => isoOf(year, monthIndex, day));
}

export function repeatCountInMonth(cycle: RepeatCycle, anchorDate: string, monthStart: string): number {
  return repeatDatesInMonth(cycle, anchorDate, monthStart).length;
}

/** The first date on or after `from` (YYYY-MM-DD) that the cycle falls on. */
export function nextRepeatDate(cycle: RepeatCycle, anchorDate: string, from: string): string | null {
  const fromDayNum = toDay(from);
  if (fromDayNum == null || toDay(anchorDate) == null) return null;
  let monthStart = `${from.slice(0, 7)}-01`;
  for (let guard = 0; guard < 3; guard += 1) {
    const hit = repeatDatesInMonth(cycle, anchorDate, monthStart).find((date) => date >= from);
    if (hit) return hit;
    const next = new Date(Date.UTC(Number(monthStart.slice(0, 4)), Number(monthStart.slice(5, 7)), 1));
    monthStart = next.toISOString().slice(0, 10);
  }
  return null;
}
