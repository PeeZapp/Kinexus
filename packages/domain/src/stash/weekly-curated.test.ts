import { describe, expect, it } from 'vitest';

import { addDaysIso } from './items';

import {
  WEEKLY_CURATED_KEYS,
  WEEKLY_CURATED_META,
  audienceFromAuRating,
  blendWeeklyCandidates,
  buildWeeklyCuratedLists,
  mergeProviderEntries,
  perthWeekOf,
  prevRankLookup,
  rankMemberTopRated,
  rankRisingAdds,
  rankWeeklySignals,
  risingFromTrending,
  weeklyEntryVisible,
  weeklyMovementLabel,
  type WeeklyCandidate,
  type WeeklyCuratedEntry,
  type WeeklySignalRow,
} from './weekly-curated';

function cand(tmdbId: number, source: 'kinexus' | 'tmdb' = 'tmdb'): WeeklyCandidate {
  return { tmdbId, mediaType: 'movie', title: `T${tmdbId}`, year: 2026, posterPath: null, source, signal: null };
}

function signal(tmdbId: number, actorId: string, isPublic: boolean): WeeklySignalRow {
  return { tmdbId, mediaType: 'movie', title: `T${tmdbId}`, year: 2026, posterPath: null, actorId, isPublic };
}

function entry(partial: Partial<WeeklyCuratedEntry> & { tmdbId: number; rank: number }): WeeklyCuratedEntry {
  return {
    weekOf: '2026-12-20',
    listKey: 'most_watched',
    mediaType: 'movie',
    providerId: 0,
    title: `T${partial.tmdbId}`,
    year: 2026,
    posterPath: '/p.jpg',
    contentRating: 'M',
    prevRank: null,
    source: 'tmdb',
    ...partial,
  };
}

describe('weekly curated lists', () => {
  it('has metadata for every key', () => {
    for (const key of WEEKLY_CURATED_KEYS) expect(WEEKLY_CURATED_META[key].key).toBe(key);
  });

  it('blends Kinexus titles first, then fillers without repeats', () => {
    const out = blendWeeklyCandidates([cand(1, 'kinexus')], [[cand(1), cand(2)], [cand(3)]], 3);
    expect(out.map((row) => [row.tmdbId, row.source])).toEqual([
      [1, 'kinexus'],
      [2, 'tmdb'],
      [3, 'tmdb'],
    ]);
  });

  it('counts every list, private ones included, by distinct household', () => {
    const ranked = rankWeeklySignals([
      signal(1, 'h1', false),
      signal(2, 'h1', false),
      signal(2, 'h1', false),
      signal(2, 'h2', false),
      signal(3, 'u1', true),
    ]);
    expect(ranked.map((row) => [row.tmdbId, row.signal])).toEqual([
      [2, 2],
      [1, 1],
      [3, 1],
    ]);
  });

  it('ranks rising adds by gain over last week', () => {
    const thisWeek = [signal(1, 'h1', false), signal(1, 'h2', false), signal(2, 'h1', false), signal(2, 'h2', false)];
    const lastWeek = [signal(2, 'h1', false)];
    expect(rankRisingAdds(thisWeek, lastWeek).map((row) => [row.tmdbId, row.signal])).toEqual([
      [1, 2],
      [2, 1],
    ]);
  });

  it('needs enough reviews for the member average', () => {
    const reviews = [8, 9, 10].map((score) => ({ ...cand(1), score }));
    const ranked = rankMemberTopRated([...reviews, { ...cand(2), score: 10 }]);
    expect(ranked.map((row) => [row.tmdbId, row.signal])).toEqual([[1, 9]]);
  });

  it('puts newly trending titles first for rising', () => {
    const out = risingFromTrending([cand(5), cand(9), cand(1)], [cand(1), cand(9), cand(7)]);
    expect(out.map((row) => row.tmdbId)).toEqual([5, 9, 1]);
  });

  it('labels movement', () => {
    expect(weeklyMovementLabel(1, null)).toBe('New');
    expect(weeklyMovementLabel(2, 5)).toBe('▲3');
    expect(weeklyMovementLabel(6, 4)).toBe('▼2');
    expect(weeklyMovementLabel(3, 3)).toBeNull();
  });

  it('uses Perth dates for the week label', () => {
    expect(perthWeekOf(new Date('2026-12-20T13:00:00Z'))).toBe('2026-12-20');
    expect(perthWeekOf(new Date('2026-12-20T17:00:00Z'))).toBe('2026-12-21');
    expect(addDaysIso('2026-12-30', 3)).toBe('2027-01-02');
  });

  it('maps AU ratings and gates non-adults', () => {
    expect(audienceFromAuRating('MA 15+')).toBe('16+');
    expect(weeklyEntryVisible({ contentRating: null }, '18+')).toBe(true);
    expect(weeklyEntryVisible({ contentRating: null }, '13+')).toBe(false);
    expect(weeklyEntryVisible({ contentRating: 'PG' }, '7+')).toBe(true);
    expect(weeklyEntryVisible({ contentRating: 'M' }, '7+')).toBe(false);
  });

  it('merges service snapshots round-robin for the viewer', () => {
    const rows = [
      entry({ listKey: 'new_on_services', providerId: 8, tmdbId: 1, rank: 1 }),
      entry({ listKey: 'new_on_services', providerId: 8, tmdbId: 2, rank: 2 }),
      entry({ listKey: 'new_on_services', providerId: 337, tmdbId: 3, rank: 1 }),
      entry({ listKey: 'new_on_services', providerId: 337, tmdbId: 1, rank: 2 }),
      entry({ listKey: 'new_on_services', providerId: 99, tmdbId: 4, rank: 1 }),
    ];
    expect(mergeProviderEntries(rows, [8, 337]).map((row) => row.tmdbId)).toEqual([1, 3, 2]);
  });

  it('builds pinned lists for one media type and drops empty ones', () => {
    const lists = buildWeeklyCuratedLists({
      entries: [
        entry({ tmdbId: 1, rank: 1, prevRank: 3 }),
        entry({ tmdbId: 2, rank: 2 }),
        entry({ tmdbId: 3, rank: 1, mediaType: 'tv' }),
        entry({ listKey: 'new_on_services', providerId: 8, tmdbId: 4, rank: 1 }),
      ],
      mediaType: 'movie',
      allowedAudience: '18+',
      providerIds: [],
    });
    expect(lists.map((list) => list.listKey)).toEqual(['most_watched']);
    expect(lists[0]?.titles.map((title) => title.tmdbId)).toEqual([1, 2]);
    expect(lists[0]?.movement['movie-1']).toBe('▲2');
    expect(lists[0]?.movement['movie-2']).toBe('New');
  });

  it('looks up last week rank per list, media type and service', () => {
    const lookup = prevRankLookup([{ listKey: 'rising', mediaType: 'tv', providerId: 0, tmdbId: 7, rank: 4 }]);
    expect(lookup('rising', 'tv', 0, 7)).toBe(4);
    expect(lookup('rising', 'movie', 0, 7)).toBeNull();
  });
});
