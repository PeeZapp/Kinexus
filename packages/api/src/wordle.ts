import {
  WORDLE_GUESSES,
  isRecentPuzzleDate,
  scoreWordleGuess,
  wordlePuzzleNumber,
  wordleStatus,
  type WordleFamilyEntry,
  type WordleRound,
} from '@kinexus/domain';

import type { SupabaseClient } from '@supabase/supabase-js';

import { createServiceClient, isServiceRoleConfigured } from './supabase-admin.js';
import { WORDLE_ANSWERS, WORDLE_GUESSES as DICTIONARY } from './wordle-words.js';

const fetchedAnswers = new Map<string, string>();

export function answerForDate(dateIso: string): string | undefined {
  const index = wordlePuzzleNumber(dateIso);
  return WORDLE_ANSWERS[index] ?? fetchedAnswers.get(dateIso);
}

/** Official daily solution. Dates past the bundled list are read from the New York Times puzzle. */
export async function resolveWordleAnswer(dateIso: string): Promise<string | undefined> {
  const known = answerForDate(dateIso);
  if (known) return known;
  try {
    const response = await fetch(`https://www.nytimes.com/svc/wordle/v2/${dateIso}.json`, {
      headers: { accept: 'application/json' },
    });
    if (!response.ok) return undefined;
    const body = (await response.json()) as { solution?: unknown; print_date?: unknown };
    if (body.print_date !== dateIso || typeof body.solution !== 'string') return undefined;
    const solution = body.solution.toLowerCase();
    if (!/^[a-z]{5}$/.test(solution)) return undefined;
    fetchedAnswers.set(dateIso, solution);
    DICTIONARY.add(solution);
    return solution;
  } catch {
    return undefined;
  }
}

export function scoreWordleRound(date: string, guesses: readonly string[], answer: string): WordleRound {
  const rows: WordleRound['rows'] = [];
  for (const raw of guesses) {
    if (rows.length >= WORDLE_GUESSES) break;
    if (wordleStatus(rows.map((row) => row.guess), answer) !== 'playing') break;
    const guess = raw.toLowerCase();
    if (!/^[a-z]{5}$/.test(guess) || !DICTIONARY.has(guess)) {
      return {
        date,
        rows,
        status: wordleStatus(rows.map((row) => row.guess), answer),
        rejected: 'Not in word list',
      };
    }
    rows.push({ guess, tiles: scoreWordleGuess(guess, answer) });
  }
  const status = wordleStatus(rows.map((row) => row.guess), answer);
  return {
    date,
    rows,
    status,
    answer: status === 'playing' ? undefined : answer,
  };
}

export async function handleOverviewWordle(body: { date?: unknown; guesses?: unknown }, now = new Date()): Promise<{
  status: number;
  body: WordleRound | { error: string };
}> {
  const date = typeof body.date === 'string' ? body.date : '';
  if (!isRecentPuzzleDate(date, now)) {
    return { status: 400, body: { error: 'That puzzle is not available today.' } };
  }
  const answer = await resolveWordleAnswer(date);
  if (!answer) return { status: 400, body: { error: 'That puzzle is not available today.' } };
  const guesses = Array.isArray(body.guesses) ? body.guesses.map((guess) => String(guess)) : [];
  return { status: 200, body: scoreWordleRound(date, guesses, answer) };
}

type FamilyMember = { userId: string; name: string };
type FamilyRow = { userId: string; guesses: readonly string[] };

/**
 * Household scoreboard for one day. Letters and the answer never leave the server;
 * colour grids are included only once the viewer has finished their own round.
 */
export function familyWordleEntries(
  viewerId: string,
  members: readonly FamilyMember[],
  rows: readonly FamilyRow[],
  date: string,
  answer: string,
): WordleFamilyEntry[] {
  const byUser = new Map(rows.map((row) => [row.userId, row.guesses]));
  const scored = members.map((member) => {
    const guesses = byUser.get(member.userId) ?? [];
    const round = guesses.length ? scoreWordleRound(date, guesses, answer) : undefined;
    return { member, round };
  });
  const viewer = scored.find((entry) => entry.member.userId === viewerId);
  const viewerDone = Boolean(viewer?.round && viewer.round.status !== 'playing');
  return scored.map(({ member, round }) => {
    const isYou = member.userId === viewerId;
    const status: WordleFamilyEntry['status'] = round?.rows.length ? round.status : 'not_started';
    const entry: WordleFamilyEntry = {
      userId: member.userId,
      name: member.name,
      isYou,
      status,
      guessCount: round?.rows.length ?? 0,
    };
    if (round?.rows.length && (isYou || viewerDone)) entry.tiles = round.rows.map((row) => row.tiles);
    return entry;
  });
}

const FAMILY_ORDER: Record<WordleFamilyEntry['status'], number> = { won: 0, lost: 1, playing: 2, not_started: 3 };

export function sortFamilyWordle(entries: WordleFamilyEntry[]): WordleFamilyEntry[] {
  return [...entries].sort((a, b) => {
    const rank = FAMILY_ORDER[a.status] - FAMILY_ORDER[b.status];
    if (rank) return rank;
    if (a.status === 'won' && a.guessCount !== b.guessCount) return a.guessCount - b.guessCount;
    return a.name.localeCompare(b.name);
  });
}

export async function handleOverviewWordleFamily(
  userId: string,
  body: { date?: unknown; householdId?: unknown },
  options: { now?: Date; admin?: SupabaseClient } = {},
): Promise<{ status: number; body: { entries: WordleFamilyEntry[] } | { error: string } }> {
  const now = options.now ?? new Date();
  const date = typeof body.date === 'string' ? body.date : '';
  const householdId = typeof body.householdId === 'string' ? body.householdId.trim() : '';
  if (!householdId) return { status: 400, body: { error: 'householdId is required' } };
  if (!isRecentPuzzleDate(date, now)) {
    return { status: 400, body: { error: 'That puzzle is not available today.' } };
  }
  if (!options.admin && !isServiceRoleConfigured()) {
    return { status: 503, body: { error: 'API service role is not configured' } };
  }
  const answer = await resolveWordleAnswer(date);
  if (!answer) return { status: 400, body: { error: 'That puzzle is not available today.' } };

  const admin = options.admin ?? createServiceClient();
  const { data: memberRows, error: memberError } = await admin
    .from('household_members')
    .select('user_id')
    .eq('household_id', householdId);
  if (memberError) return { status: 500, body: { error: memberError.message } };
  const memberIds = (memberRows ?? []).map((row) => String((row as { user_id: unknown }).user_id));
  if (!memberIds.includes(userId)) return { status: 403, body: { error: 'Not a member of this household' } };

  const [{ data: profiles, error: profileError }, { data: days, error: dayError }] = await Promise.all([
    admin.from('profiles').select('id, display_name').in('id', memberIds),
    admin.from('user_wordle_days').select('user_id, guesses').eq('played_on', date).in('user_id', memberIds),
  ]);
  if (profileError) return { status: 500, body: { error: profileError.message } };
  if (dayError) return { status: 500, body: { error: dayError.message } };

  const names = new Map(
    (profiles ?? []).map((row) => {
      const profile = row as { id: string; display_name: string | null };
      return [profile.id, profile.display_name?.trim() || 'Family member'];
    }),
  );
  const members = memberIds.map((id) => ({ userId: id, name: names.get(id) ?? 'Family member' }));
  const rows = (days ?? []).map((row) => {
    const day = row as { user_id: string; guesses: string[] | null };
    return { userId: day.user_id, guesses: day.guesses ?? [] };
  });
  return { status: 200, body: { entries: sortFamilyWordle(familyWordleEntries(userId, members, rows, date, answer)) } };
}
