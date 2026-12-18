import type { CuratedWatchlist, CuratedWatchlistTitle } from './curated';
import { canViewAudience, normalizeAuCertification, type WatchlistAudience } from './ratings';
import type { WatchlistMediaType } from './types';

/**
 * Weekly curated lists: rebuilt every Sunday night (Perth) by the API cron and
 * pinned above the hand-picked shelves on the watchlist's Curated tab.
 */
export const WEEKLY_CURATED_KEYS = [
  'most_watched',
  'most_added',
  'upcoming',
  'rising',
  'new_on_services',
  'top_rated',
  'hidden_gems',
  'family_picks',
] as const;

export type WeeklyCuratedKey = (typeof WEEKLY_CURATED_KEYS)[number];

export type WeeklyCuratedSource = 'kinexus' | 'tmdb';

export type WeeklyCuratedMeta = {
  key: WeeklyCuratedKey;
  name: string;
  blurb: string;
  /** Built per streaming service and merged for each viewer's picked services. */
  perProvider?: boolean;
};

export const WEEKLY_CURATED_LIMIT = 20;

/**
 * Titles from private (household) lists only count once this many different
 * households have them, so a list never reveals what one household is watching.
 */
export const WEEKLY_PRIVATE_MIN_HOUSEHOLDS = 2;

/** Member average only counts once a title has this many reviews. */
export const WEEKLY_TOP_RATED_MIN_REVIEWS = 3;

export const WEEKLY_CURATED_META: Record<WeeklyCuratedKey, WeeklyCuratedMeta> = {
  most_watched: {
    key: 'most_watched',
    name: 'Most watched this week',
    blurb: 'What Kinexus members watched and reviewed in the last 7 days, topped up with what is trending.',
  },
  most_added: {
    key: 'most_added',
    name: 'Most added',
    blurb: 'The titles on the most Kinexus watchlists, all time.',
  },
  upcoming: {
    key: 'upcoming',
    name: 'Coming soon',
    blurb: 'The most anticipated releases in Australia over the next three months.',
  },
  rising: {
    key: 'rising',
    name: 'Rising',
    blurb: 'Titles picking up the most new adds and buzz compared with last week.',
  },
  new_on_services: {
    key: 'new_on_services',
    name: 'New on your services',
    blurb: 'Recent releases now streaming on the services you picked.',
    perProvider: true,
  },
  top_rated: {
    key: 'top_rated',
    name: 'Top rated by members',
    blurb: 'The best average member scores, with the best-reviewed recent releases filling in.',
  },
  hidden_gems: {
    key: 'hidden_gems',
    name: 'Hidden gems',
    blurb: 'Highly rated titles that not many people have found yet.',
  },
  family_picks: {
    key: 'family_picks',
    name: 'Family picks',
    blurb: 'Popular G and PG titles the whole family can watch.',
  },
};

const WEEKLY_KEY_SET = new Set<string>(WEEKLY_CURATED_KEYS);

export function isWeeklyCuratedKey(value: string): value is WeeklyCuratedKey {
  return WEEKLY_KEY_SET.has(value);
}

/** A title the weekly job is considering for one list. */
export type WeeklyCandidate = {
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  source: WeeklyCuratedSource;
  /** What the ranking was based on (count, average score or TMDB popularity). */
  signal: number | null;
};

/** One stored row of a weekly snapshot, as the app reads it. */
export type WeeklyCuratedEntry = {
  weekOf: string;
  listKey: WeeklyCuratedKey;
  mediaType: WatchlistMediaType;
  providerId: number;
  rank: number;
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
  contentRating: string | null;
  prevRank: number | null;
  source: WeeklyCuratedSource;
};

function candidateKey(row: { mediaType: WatchlistMediaType; tmdbId: number }): string {
  return `${row.mediaType}-${row.tmdbId}`;
}

/**
 * Kinexus-ranked titles first, then each filler source in order, without
 * repeats, cut to `limit`.
 */
export function blendWeeklyCandidates(
  primary: readonly WeeklyCandidate[],
  fillers: readonly (readonly WeeklyCandidate[])[],
  limit = WEEKLY_CURATED_LIMIT,
  exclude: ReadonlySet<string> = new Set(),
): WeeklyCandidate[] {
  const out: WeeklyCandidate[] = [];
  const seen = new Set<string>(exclude);
  for (const group of [primary, ...fillers]) {
    for (const row of group) {
      if (out.length >= limit) return out;
      const key = candidateKey(row);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(row);
    }
  }
  return out;
}

export type WeeklySignalRow = {
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  /** Who the signal came from: a user id for public rows, a household id for private ones. */
  actorId: string;
  /** Public rows (global reviews, public watched) count from one person. */
  isPublic: boolean;
  at?: string | null;
};

type SignalAcc = {
  row: WeeklySignalRow;
  publicActors: Set<string>;
  privateActors: Set<string>;
  events: number;
  latest: string;
};

/**
 * Rank titles by how many different people/households signalled them.
 * Private-only titles need {@link WEEKLY_PRIVATE_MIN_HOUSEHOLDS} households.
 */
export function rankWeeklySignals(
  rows: readonly WeeklySignalRow[],
  minPrivateHouseholds = WEEKLY_PRIVATE_MIN_HOUSEHOLDS,
): WeeklyCandidate[] {
  const map = new Map<string, SignalAcc>();
  for (const row of rows) {
    const key = candidateKey(row);
    let acc = map.get(key);
    if (!acc) {
      acc = { row, publicActors: new Set(), privateActors: new Set(), events: 0, latest: '' };
      map.set(key, acc);
    }
    if (row.isPublic) acc.publicActors.add(row.actorId);
    else acc.privateActors.add(row.actorId);
    acc.events += 1;
    if (row.at && row.at > acc.latest) acc.latest = row.at;
    if (!acc.row.posterPath && row.posterPath) acc.row = { ...acc.row, posterPath: row.posterPath };
  }
  return [...map.values()]
    .filter((acc) => acc.publicActors.size > 0 || acc.privateActors.size >= minPrivateHouseholds)
    .map((acc) => ({ acc, people: acc.publicActors.size + acc.privateActors.size }))
    .sort(
      (a, b) =>
        b.people - a.people ||
        b.acc.events - a.acc.events ||
        b.acc.latest.localeCompare(a.acc.latest) ||
        a.acc.row.title.localeCompare(b.acc.row.title),
    )
    .map(({ acc, people }) => ({
      tmdbId: acc.row.tmdbId,
      mediaType: acc.row.mediaType,
      title: acc.row.title,
      year: acc.row.year,
      posterPath: acc.row.posterPath,
      source: 'kinexus' as const,
      signal: people,
    }));
}

/**
 * Titles gaining the most households this week compared with last week.
 * Only titles with at least `minPrivateHouseholds` adds this week qualify.
 */
export function rankRisingAdds(
  thisWeek: readonly WeeklySignalRow[],
  lastWeek: readonly WeeklySignalRow[],
  minPrivateHouseholds = WEEKLY_PRIVATE_MIN_HOUSEHOLDS,
): WeeklyCandidate[] {
  const before = new Map<string, Set<string>>();
  for (const row of lastWeek) {
    const key = candidateKey(row);
    const set = before.get(key) ?? new Set<string>();
    set.add(row.actorId);
    before.set(key, set);
  }
  return rankWeeklySignals(thisWeek, minPrivateHouseholds)
    .map((row) => ({ row, delta: (row.signal ?? 0) - (before.get(candidateKey(row))?.size ?? 0) }))
    .filter((entry) => entry.delta > 0)
    .sort((a, b) => b.delta - a.delta || (b.row.signal ?? 0) - (a.row.signal ?? 0))
    .map((entry) => ({ ...entry.row, signal: entry.delta }));
}

export type WeeklyReviewRow = {
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  score: number;
};

/** Best member average, counting only titles with enough reviews. */
export function rankMemberTopRated(
  reviews: readonly WeeklyReviewRow[],
  minReviews = WEEKLY_TOP_RATED_MIN_REVIEWS,
): WeeklyCandidate[] {
  const map = new Map<string, { row: WeeklyReviewRow; sum: number; count: number }>();
  for (const review of reviews) {
    const key = candidateKey(review);
    const acc = map.get(key) ?? { row: review, sum: 0, count: 0 };
    acc.sum += review.score;
    acc.count += 1;
    map.set(key, acc);
  }
  return [...map.values()]
    .filter((acc) => acc.count >= minReviews)
    .map((acc) => ({ acc, avg: acc.sum / acc.count }))
    .sort((a, b) => b.avg - a.avg || b.acc.count - a.acc.count || a.acc.row.title.localeCompare(b.acc.row.title))
    .map(({ acc, avg }) => ({
      tmdbId: acc.row.tmdbId,
      mediaType: acc.row.mediaType,
      title: acc.row.title,
      year: acc.row.year,
      posterPath: acc.row.posterPath,
      source: 'kinexus' as const,
      signal: Math.round(avg * 10) / 10,
    }));
}

/**
 * TMDB "rising" order: titles trending today that are not yet in the weekly
 * trending top list come first, then the rest of today's order.
 */
export function risingFromTrending(
  day: readonly WeeklyCandidate[],
  week: readonly WeeklyCandidate[],
  weekTop = WEEKLY_CURATED_LIMIT,
): WeeklyCandidate[] {
  const weekRank = new Map<string, number>();
  week.forEach((row, index) => weekRank.set(candidateKey(row), index + 1));
  const fresh: WeeklyCandidate[] = [];
  const climbing: { row: WeeklyCandidate; gain: number }[] = [];
  day.forEach((row, index) => {
    const prior = weekRank.get(candidateKey(row));
    if (prior == null || prior > weekTop) fresh.push(row);
    else climbing.push({ row, gain: prior - (index + 1) });
  });
  climbing.sort((a, b) => b.gain - a.gain);
  return [...fresh, ...climbing.map((entry) => entry.row)];
}

/** Date (YYYY-MM-DD) in Perth for the run, used as the snapshot's week label. */
export function perthWeekOf(now: Date = new Date()): string {
  const perth = new Date(now.getTime() + 8 * 60 * 60 * 1000);
  return perth.toISOString().slice(0, 10);
}

/** Shift a YYYY-MM-DD date by whole days (UTC arithmetic). */
export function addDaysIso(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** AU certificate → audience band. Unknown → null. */
export function audienceFromAuRating(rating: string | null | undefined): WatchlistAudience | null {
  const cert = normalizeAuCertification(rating);
  if (cert === 'G') return 'all';
  if (cert === 'PG') return '7+';
  if (cert === 'M') return '13+';
  if (cert === 'MA15+') return '16+';
  if (cert === 'R18+') return '18+';
  return null;
}

/** Adults see everything; anyone else only sees titles with a known rating they are allowed. */
export function weeklyEntryVisible(entry: Pick<WeeklyCuratedEntry, 'contentRating'>, allowed: WatchlistAudience): boolean {
  if (allowed === '18+') return true;
  const audience = audienceFromAuRating(entry.contentRating);
  return audience != null && canViewAudience(allowed, audience);
}

/** "▲3", "▼2", "New" or null for no change. */
export function weeklyMovementLabel(rank: number, prevRank: number | null): string | null {
  if (prevRank == null) return 'New';
  if (prevRank > rank) return `▲${prevRank - rank}`;
  if (prevRank < rank) return `▼${rank - prevRank}`;
  return null;
}

export type WeeklyCuratedList = CuratedWatchlist & {
  weekly: true;
  listKey: WeeklyCuratedKey;
  mediaType: WatchlistMediaType;
  weekOf: string;
  /** Movement label per title key (`movie-123`). */
  movement: Readonly<Record<string, string | null>>;
};

export function weeklyCuratedListId(key: WeeklyCuratedKey, mediaType: WatchlistMediaType): string {
  return `weekly-${key}-${mediaType}`;
}

/**
 * Merge per-service snapshots for the viewer's services: round-robin by rank,
 * no repeats, cut to `limit`.
 */
export function mergeProviderEntries(
  entries: readonly WeeklyCuratedEntry[],
  providerIds: readonly number[],
  limit = WEEKLY_CURATED_LIMIT,
): WeeklyCuratedEntry[] {
  const picked = new Set(providerIds);
  const byProvider = new Map<number, WeeklyCuratedEntry[]>();
  for (const entry of entries) {
    if (!picked.has(entry.providerId)) continue;
    const list = byProvider.get(entry.providerId) ?? [];
    list.push(entry);
    byProvider.set(entry.providerId, list);
  }
  const queues = [...byProvider.values()].map((list) => [...list].sort((a, b) => a.rank - b.rank));
  const out: WeeklyCuratedEntry[] = [];
  const seen = new Set<string>();
  let index = 0;
  while (out.length < limit && queues.some((queue) => index < queue.length)) {
    for (const queue of queues) {
      const entry = queue[index];
      if (!entry || out.length >= limit) continue;
      const key = candidateKey(entry);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...entry, rank: out.length + 1, prevRank: null });
    }
    index += 1;
  }
  return out;
}

/**
 * Turn stored rows into pinned lists for one media type and viewer.
 * Lists with no visible titles are left out.
 */
export function buildWeeklyCuratedLists(input: {
  entries: readonly WeeklyCuratedEntry[];
  mediaType: WatchlistMediaType;
  allowedAudience: WatchlistAudience;
  providerIds: readonly number[];
}): WeeklyCuratedList[] {
  const lists: WeeklyCuratedList[] = [];
  for (const key of WEEKLY_CURATED_KEYS) {
    const meta = WEEKLY_CURATED_META[key];
    let rows = input.entries.filter((entry) => entry.listKey === key && entry.mediaType === input.mediaType);
    if (meta.perProvider) {
      rows = mergeProviderEntries(rows, input.providerIds);
    } else {
      rows = rows.filter((entry) => entry.providerId === 0).sort((a, b) => a.rank - b.rank);
    }
    rows = rows.filter((entry) => weeklyEntryVisible(entry, input.allowedAudience));
    if (rows.length === 0) continue;
    const titles: CuratedWatchlistTitle[] = rows.map((entry) => ({
      tmdbId: entry.tmdbId,
      mediaType: entry.mediaType,
      title: entry.title,
      year: entry.year ?? 0,
      posterPath: entry.posterPath ?? '',
    }));
    const movement: Record<string, string | null> = {};
    rows.forEach((entry, index) => {
      movement[candidateKey(entry)] = meta.perProvider ? null : weeklyMovementLabel(index + 1, entry.prevRank);
    });
    lists.push({
      id: weeklyCuratedListId(key, input.mediaType),
      name: meta.name,
      blurb: meta.blurb,
      audience: input.allowedAudience,
      titles,
      weekly: true,
      listKey: key,
      mediaType: input.mediaType,
      weekOf: rows[0]?.weekOf ?? '',
      movement,
    });
  }
  return lists;
}

/** Previous rank lookup for the new snapshot: same list, media type and service. */
export function prevRankLookup(
  previous: readonly Pick<WeeklyCuratedEntry, 'listKey' | 'mediaType' | 'providerId' | 'tmdbId' | 'rank'>[],
): (listKey: WeeklyCuratedKey, mediaType: WatchlistMediaType, providerId: number, tmdbId: number) => number | null {
  const map = new Map<string, number>();
  for (const row of previous) {
    map.set(`${row.listKey}|${row.mediaType}|${row.providerId}|${row.tmdbId}`, row.rank);
  }
  return (listKey, mediaType, providerId, tmdbId) =>
    map.get(`${listKey}|${mediaType}|${providerId}|${tmdbId}`) ?? null;
}
