export type StepDurationMatch = {
  /** Inclusive start index in the original string. */
  start: number;
  /** Exclusive end index in the original string. */
  end: number;
  /** Matched substring as written. */
  text: string;
  /** Parsed duration in whole seconds (minimum 1). */
  seconds: number;
};

const FRACTIONS: Record<string, number> = {
  '½': 0.5,
  '¼': 0.25,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
};

function parseAmount(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed in FRACTIONS) return FRACTIONS[trimmed]!;
  const mixed = trimmed.match(/^(\d+)\s*([½¼¾⅓⅔])$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const frac = FRACTIONS[mixed[2]!] ?? 0;
    return whole + frac;
  }
  const n = Number(trimmed.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function unitToSeconds(amount: number, unit: string): number | null {
  const u = unit.toLowerCase();
  if (/^(hours?|hrs?|h)$/.test(u)) return Math.round(amount * 3600);
  if (/^(minutes?|mins?|m)$/.test(u)) return Math.round(amount * 60);
  if (/^(seconds?|secs?|s)$/.test(u)) return Math.round(amount);
  return null;
}

type RawMatch = { start: number; end: number; text: string; seconds: number };

/**
 * Finds cook-time phrases in free-text method steps (Paprika-style).
 * Supports ranges ("10-15 minutes" → first value), compounds ("1 hour 30 minutes"),
 * and common abbreviations. Overlapping matches keep the longest span.
 */
export function findStepDurations(text: string): StepDurationMatch[] {
  if (!text) return [];

  const raw: RawMatch[] = [];

  const push = (start: number, end: number, seconds: number) => {
    if (seconds < 1 || end <= start) return;
    raw.push({ start, end, text: text.slice(start, end), seconds: Math.max(1, Math.floor(seconds)) });
  };

  // 1 hour 30 minutes / 1 hr 15 min
  const compound =
    /\b(\d+(?:[.,]\d+)?|[½¼¾⅓⅔]|\d+\s*[½¼¾⅓⅔])\s*(hours?|hrs?|h)\s*(?:and\s+)?(\d+(?:[.,]\d+)?|[½¼¾⅓⅔]|\d+\s*[½¼¾⅓⅔])\s*(minutes?|mins?|m)\b/gi;
  for (const m of text.matchAll(compound)) {
    const hours = parseAmount(m[1] ?? '');
    const mins = parseAmount(m[3] ?? '');
    if (hours == null || mins == null) continue;
    const seconds = unitToSeconds(hours, m[2] ?? 'h')! + unitToSeconds(mins, m[4] ?? 'm')!;
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, seconds);
  }

  // Ranges: 10-15 minutes, 1 to 2 hours
  const range =
    /\b(\d+(?:[.,]\d+)?|[½¼¾⅓⅔]|\d+\s*[½¼¾⅓⅔])\s*(?:-|–|—|to)\s*(\d+(?:[.,]\d+)?|[½¼¾⅓⅔]|\d+\s*[½¼¾⅓⅔])\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi;
  for (const m of text.matchAll(range)) {
    const first = parseAmount(m[1] ?? '');
    if (first == null) continue;
    const seconds = unitToSeconds(first, m[3] ?? '');
    if (seconds == null) continue;
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, seconds);
  }

  // an hour / a minute
  const article = /\b(an?\s+)(half\s+)?(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi;
  for (const m of text.matchAll(article)) {
    const half = Boolean(m[2]);
    const unit = m[3] ?? '';
    const amount = half ? 0.5 : 1;
    const seconds = unitToSeconds(amount, unit);
    if (seconds == null) continue;
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, seconds);
  }

  // Simple: 10 minutes, 30 secs, 2h — avoid matching 10ml / 2hrsX via unit boundaries
  const simple =
    /\b(\d+(?:[.,]\d+)?|[½¼¾⅓⅔]|\d+\s*[½¼¾⅓⅔])\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi;
  for (const m of text.matchAll(simple)) {
    const amount = parseAmount(m[1] ?? '');
    if (amount == null) continue;
    const unit = m[2] ?? '';
    // Bare "m" / "s" / "h" after a number is fine; reject if followed by more letters (already \b).
    const seconds = unitToSeconds(amount, unit);
    if (seconds == null) continue;
    // Skip tiny "1s" noise? Keep — user can dismiss.
    push(m.index ?? 0, (m.index ?? 0) + m[0].length, seconds);
  }

  // Drop overlaps: prefer longer spans, then earlier start.
  raw.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const kept: RawMatch[] = [];
  for (const match of raw) {
    if (kept.some((k) => match.start < k.end && match.end > k.start)) continue;
    kept.push(match);
  }
  kept.sort((a, b) => a.start - b.start);
  return kept;
}

/** Human label for a duration, e.g. "10 min", "1 hr 30 min", "45 sec". */
export function formatStepDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return `${safe} sec`;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    if (mins === 0 && secs === 0) return hours === 1 ? '1 hr' : `${hours} hr`;
    if (secs === 0) return `${hours} hr ${mins} min`;
    return `${hours} hr ${mins} min`;
  }
  if (secs === 0) return `${mins} min`;
  return `${mins} min ${secs} sec`;
}
