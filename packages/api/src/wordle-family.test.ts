import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import { answerForDate, familyWordleEntries, handleOverviewWordleFamily, sortFamilyWordle } from './wordle.js';

const DATE = '2026-10-17'; // answer: gaffe
const answer = answerForDate(DATE) ?? '';
const members = [
  { userId: 'me', name: 'Me' },
  { userId: 'sam', name: 'Sam' },
  { userId: 'kim', name: 'Kim' },
  { userId: 'jo', name: 'Jo' },
];

describe('family wordle', () => {
  it('hides other grids until the viewer finishes and never sends letters', () => {
    const rows = [
      { userId: 'me', guesses: ['aahed'] },
      { userId: 'sam', guesses: ['aahed', 'gaffe'] },
      { userId: 'kim', guesses: ['cigar'] },
    ];
    const entries = familyWordleEntries('me', members, rows, DATE, answer);
    const byId = Object.fromEntries(entries.map((entry) => [entry.userId, entry]));
    expect(byId.me).toMatchObject({ isYou: true, status: 'playing', guessCount: 1 });
    expect(byId.me?.tiles).toHaveLength(1);
    expect(byId.sam).toMatchObject({ status: 'won', guessCount: 2 });
    expect(byId.sam?.tiles).toBeUndefined();
    expect(byId.jo).toMatchObject({ status: 'not_started', guessCount: 0 });
    const json = JSON.stringify(entries);
    expect(json).not.toMatch(/gaffe|aahed|cigar/);
  });

  it('shows grids once the viewer is done, and ranks winners by guesses', () => {
    const rows = [
      { userId: 'me', guesses: ['aahed', 'cigar', 'gaffe'] },
      { userId: 'sam', guesses: ['aahed', 'gaffe'] },
      { userId: 'kim', guesses: ['cigar'] },
    ];
    const entries = sortFamilyWordle(familyWordleEntries('me', members, rows, DATE, answer));
    expect(entries.map((entry) => entry.userId)).toEqual(['sam', 'me', 'kim', 'jo']);
    expect(entries[0]?.tiles?.[1]).toEqual(['correct', 'correct', 'correct', 'correct', 'correct']);
    expect(entries[2]?.tiles).toHaveLength(1);
    expect(entries[3]?.tiles).toBeUndefined();
  });

  it('refuses viewers outside the household', async () => {
    const admin = fakeAdmin({ household_members: [{ user_id: 'sam' }] });
    const result = await handleOverviewWordleFamily(
      'me',
      { date: DATE, householdId: 'h1' },
      { now: new Date('2026-10-17T12:00:00'), admin },
    );
    expect(result.status).toBe(403);
  });

  it('returns named, scored entries for members', async () => {
    const admin = fakeAdmin({
      household_members: [{ user_id: 'me' }, { user_id: 'sam' }],
      profiles: [
        { id: 'me', display_name: 'Me' },
        { id: 'sam', display_name: null },
      ],
      user_wordle_days: [{ user_id: 'sam', guesses: ['gaffe'] }],
    });
    const result = await handleOverviewWordleFamily(
      'me',
      { date: DATE, householdId: 'h1' },
      { now: new Date('2026-10-17T12:00:00'), admin },
    );
    expect(result.status).toBe(200);
    if (!('entries' in result.body)) throw new Error('expected entries');
    expect(result.body.entries).toEqual([
      { userId: 'sam', name: 'Family member', isYou: false, status: 'won', guessCount: 1 },
      { userId: 'me', name: 'Me', isYou: true, status: 'not_started', guessCount: 0 },
    ]);
  });
});

/** Minimal chainable stand-in: every filter is ignored, the table's rows are returned as-is. */
function fakeAdmin(tables: Record<string, unknown[]>) {
  return {
    from(table: string) {
      const result = { data: tables[table] ?? [], error: null };
      const chain: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'in']) chain[method] = () => chain;
      chain.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
      return chain;
    },
  } as unknown as SupabaseClient;
}
