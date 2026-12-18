import {
  WEEKLY_CURATED_LIMIT,
  addDaysIso,
  blendWeeklyCandidates,
  normalizeAuCertification,
  perthWeekOf,
  prevRankLookup,
  rankMemberTopRated,
  rankRisingAdds,
  rankWeeklySignals,
  risingFromTrending,
  type WatchlistMediaType,
  type WeeklyCandidate,
  type WeeklyCuratedKey,
  type WeeklyReviewRow,
  type WeeklySignalRow,
} from '@kinexus/domain';
import type { SupabaseClient } from '@supabase/supabase-js';

import { cronAuthorized } from '../prices.js';
import { createServiceClient, isServiceRoleConfigured } from '../supabase-admin.js';
import { fetchAuCertification, fetchTmdbChart, type TmdbChartRow } from './tmdb.js';

/**
 * Weekly curated lists for the watchlist's Curated tab.
 *
 * One Vercel cron (Sunday 21:00 Perth) rebuilds every list in one run and stores
 * it as a snapshot in `watchlist_weekly_entries`, with last week's rank so the
 * app can show movement. Kinexus activity ranks first; TMDB fills the rest
 * until there are enough members to fill a top 20 on our own.
 */

const COUNTRY = 'AU';
const MEDIA_TYPES: readonly WatchlistMediaType[] = ['movie', 'tv'];
/** Services snapshotted for "New on your services": the most-picked ones. */
const MAX_PROVIDERS = 8;
const CERT_CONCURRENCY = 8;
const KEEP_WEEKS = 12;
const ROW_LIMIT = 20000;

type EntryInsert = {
  week_of: string;
  list_key: WeeklyCuratedKey;
  media_type: WatchlistMediaType;
  provider_id: number;
  rank: number;
  tmdb_id: number;
  title: string;
  year: number | null;
  poster_path: string | null;
  content_rating: string | null;
  prev_rank: number | null;
  source: 'kinexus' | 'tmdb';
  signal: number | null;
};

type BuiltList = {
  listKey: WeeklyCuratedKey;
  mediaType: WatchlistMediaType;
  providerId: number;
  rows: WeeklyCandidate[];
  /** Keep only titles rated at or under PG (Family picks). */
  familyOnly?: boolean;
};

export type WeeklyCuratedResult = {
  ok: boolean;
  weekOf: string;
  lists: number;
  entries: number;
  failed: string[];
  skipped?: string;
};

type TitleMeta = {
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
};

function isMediaType(value: unknown): value is WatchlistMediaType {
  return value === 'movie' || value === 'tv';
}

function fromChart(rows: readonly TmdbChartRow[], signal: (row: TmdbChartRow) => number = (row) => row.popularity): WeeklyCandidate[] {
  return rows.map((row) => ({
    tmdbId: row.tmdbId,
    mediaType: row.mediaType,
    title: row.title,
    year: row.year,
    posterPath: row.posterPath,
    source: 'tmdb' as const,
    signal: Math.round(signal(row) * 10) / 10,
  }));
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index] as T);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

// ---------------------------------------------------------------------------
// Kinexus data
// ---------------------------------------------------------------------------

type ListRow = { id: string; kind: string };
type ItemRow = { household_id: string; list_id: string; title_id: string; status: string; added_at: string };
type TitleRow = {
  id: string;
  tmdb_id: number;
  media_type: string;
  title: string;
  year: number | null;
  poster_path: string | null;
};

type KinexusData = {
  watchedThisWeek: WeeklySignalRow[];
  addsAllTime: WeeklySignalRow[];
  addsThisWeek: WeeklySignalRow[];
  addsLastWeek: WeeklySignalRow[];
  reviews: WeeklyReviewRow[];
};

async function loadTitles(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, TitleMeta>> {
  const map = new Map<string, TitleMeta>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await admin
      .from('watchlist_titles')
      .select('id, tmdb_id, media_type, title, year, poster_path')
      .in('id', unique.slice(i, i + 200));
    if (error) throw error;
    for (const row of (data ?? []) as TitleRow[]) {
      if (!isMediaType(row.media_type)) continue;
      map.set(row.id, {
        tmdbId: row.tmdb_id,
        mediaType: row.media_type,
        title: row.title,
        year: row.year,
        posterPath: row.poster_path,
      });
    }
  }
  return map;
}

async function loadKinexusData(admin: SupabaseClient, now: Date): Promise<KinexusData> {
  const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString();
  const twoWeeksAgo = new Date(now.getTime() - 14 * 86400000).toISOString();

  const { data: listData, error: listError } = await admin.from('watchlist_lists').select('id, kind').limit(ROW_LIMIT);
  if (listError) throw listError;
  const kindById = new Map(((listData ?? []) as ListRow[]).map((row) => [row.id, row.kind]));

  const { data: itemData, error: itemError } = await admin
    .from('watchlist_items')
    .select('household_id, list_id, title_id, status, added_at')
    .limit(ROW_LIMIT);
  if (itemError) throw itemError;
  const items = (itemData ?? []) as ItemRow[];
  const titles = await loadTitles(
    admin,
    items.map((row) => row.title_id),
  );

  function privateSignal(row: ItemRow): WeeklySignalRow | null {
    const title = titles.get(row.title_id);
    if (!title) return null;
    return { ...title, actorId: row.household_id, isPublic: false, at: row.added_at };
  }

  const watchedThisWeek: WeeklySignalRow[] = [];
  const addsAllTime: WeeklySignalRow[] = [];
  const addsThisWeek: WeeklySignalRow[] = [];
  const addsLastWeek: WeeklySignalRow[] = [];
  for (const row of items) {
    const kind = kindById.get(row.list_id);
    // Private watched lists never feed shared lists.
    if (!kind || kind === 'watched_private') continue;
    const signal = privateSignal(row);
    if (!signal) continue;
    if (row.status === 'watched' && row.added_at >= weekAgo) watchedThisWeek.push(signal);
    if (kind !== 'custom') continue;
    addsAllTime.push(signal);
    if (row.added_at >= weekAgo) addsThisWeek.push(signal);
    else if (row.added_at >= twoWeeksAgo) addsLastWeek.push(signal);
  }

  const [{ data: publicWatched, error: publicError }, { data: reviewData, error: reviewError }] = await Promise.all([
    admin
      .from('watchlist_public_watched')
      .select('user_id, tmdb_id, media_type, title, year, poster_path, created_at')
      .gte('created_at', weekAgo)
      .limit(ROW_LIMIT),
    admin
      .from('watchlist_global_reviews')
      .select('user_id, tmdb_id, media_type, title, year, poster_path, score, created_at')
      .limit(ROW_LIMIT),
  ]);
  if (publicError) throw publicError;
  if (reviewError) throw reviewError;

  for (const row of publicWatched ?? []) {
    if (!isMediaType(row.media_type)) continue;
    watchedThisWeek.push({
      tmdbId: row.tmdb_id,
      mediaType: row.media_type,
      title: row.title,
      year: row.year,
      posterPath: row.poster_path,
      actorId: row.user_id,
      isPublic: true,
      at: row.created_at,
    });
  }

  const reviews: WeeklyReviewRow[] = [];
  for (const row of reviewData ?? []) {
    if (!isMediaType(row.media_type)) continue;
    const title = row.title?.trim() || (row.media_type === 'tv' ? 'Series' : 'Movie');
    reviews.push({
      tmdbId: row.tmdb_id,
      mediaType: row.media_type,
      title,
      year: row.year,
      posterPath: row.poster_path,
      score: row.score,
    });
    if (row.created_at >= weekAgo) {
      watchedThisWeek.push({
        tmdbId: row.tmdb_id,
        mediaType: row.media_type,
        title,
        year: row.year,
        posterPath: row.poster_path,
        actorId: row.user_id,
        isPublic: true,
        at: row.created_at,
      });
    }
  }

  return { watchedThisWeek, addsAllTime, addsThisWeek, addsLastWeek, reviews };
}

async function loadTopProviders(admin: SupabaseClient): Promise<number[]> {
  const { data, error } = await admin.from('user_watchlist_prefs').select('provider_ids').limit(ROW_LIMIT);
  if (error) throw error;
  const counts = new Map<number, number>();
  for (const row of data ?? []) {
    for (const id of (row.provider_ids ?? []) as number[]) {
      if (!Number.isInteger(id) || id <= 0) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, MAX_PROVIDERS)
    .map(([id]) => id);
}

// ---------------------------------------------------------------------------
// Building each list
// ---------------------------------------------------------------------------

function isoWeekNumber(date: string): number {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

function byMedia(rows: readonly WeeklyCandidate[], mediaType: WatchlistMediaType): WeeklyCandidate[] {
  return rows.filter((row) => row.mediaType === mediaType);
}

function dateParam(mediaType: WatchlistMediaType, bound: 'gte' | 'lte'): string {
  return mediaType === 'movie' ? `primary_release_date.${bound}` : `first_air_date.${bound}`;
}

async function buildListsForMedia(
  mediaType: WatchlistMediaType,
  today: string,
  kinexus: KinexusData,
): Promise<{ lists: BuiltList[]; failed: string[] }> {
  const lists: BuiltList[] = [];
  const failed: string[] = [];
  const discover = mediaType === 'tv' ? '/discover/tv' : '/discover/movie';

  async function attempt(key: WeeklyCuratedKey, build: () => Promise<Omit<BuiltList, 'listKey' | 'mediaType' | 'providerId'>>) {
    try {
      const built = await build();
      lists.push({ listKey: key, mediaType, providerId: 0, ...built });
    } catch (err) {
      failed.push(`${key}/${mediaType}: ${err instanceof Error ? err.message.slice(0, 120) : 'failed'}`);
    }
  }

  // Shared TMDB charts, fetched once per media type.
  const [trendingWeek, trendingDay, popular] = await Promise.all([
    fetchTmdbChart(`/trending/${mediaType}/week`, mediaType).catch(() => [] as TmdbChartRow[]),
    fetchTmdbChart(`/trending/${mediaType}/day`, mediaType).catch(() => [] as TmdbChartRow[]),
    fetchTmdbChart(`/${mediaType}/popular`, mediaType, { region: COUNTRY }).catch(() => [] as TmdbChartRow[]),
  ]);
  const trendingWeekRows = fromChart(trendingWeek);

  await attempt('most_watched', async () => ({
    rows: blendWeeklyCandidates(byMedia(rankWeeklySignals(kinexus.watchedThisWeek), mediaType), [
      trendingWeekRows,
      fromChart(popular),
    ]),
  }));

  await attempt('most_added', async () => ({
    rows: blendWeeklyCandidates(byMedia(rankWeeklySignals(kinexus.addsAllTime), mediaType), [
      fromChart(popular),
      trendingWeekRows,
    ]),
  }));

  await attempt('upcoming', async () => {
    const params: Record<string, string> = {
      sort_by: 'popularity.desc',
      [dateParam(mediaType, 'gte')]: addDaysIso(today, 1),
      [dateParam(mediaType, 'lte')]: addDaysIso(today, 90),
    };
    if (mediaType === 'movie') {
      params.region = COUNTRY;
      params.with_release_type = '2|3';
    }
    const [page1, page2] = await Promise.all([
      fetchTmdbChart(discover, mediaType, { ...params, page: '1' }),
      fetchTmdbChart(discover, mediaType, { ...params, page: '2' }),
    ]);
    return { rows: blendWeeklyCandidates([], [fromChart(page1), fromChart(page2)]) };
  });

  await attempt('rising', async () => ({
    rows: blendWeeklyCandidates(
      byMedia(rankRisingAdds(kinexus.addsThisWeek, kinexus.addsLastWeek), mediaType),
      [risingFromTrending(fromChart(trendingDay), trendingWeekRows)],
    ),
  }));

  await attempt('top_rated', async () => {
    const recent = await fetchTmdbChart(discover, mediaType, {
      sort_by: 'vote_average.desc',
      'vote_count.gte': mediaType === 'movie' ? '300' : '150',
      [dateParam(mediaType, 'gte')]: addDaysIso(today, -730),
      [dateParam(mediaType, 'lte')]: today,
    });
    return {
      rows: blendWeeklyCandidates(byMedia(rankMemberTopRated(kinexus.reviews), mediaType), [
        fromChart(recent, (row) => row.voteAverage),
      ]),
    };
  });

  await attempt('hidden_gems', async () => {
    // Rotate through pages so the list changes each week.
    const page = String((isoWeekNumber(today) % 5) + 1);
    const gems = await fetchTmdbChart(discover, mediaType, {
      sort_by: 'vote_average.desc',
      'vote_average.gte': '7.4',
      'vote_count.gte': mediaType === 'movie' ? '80' : '40',
      'vote_count.lte': mediaType === 'movie' ? '1500' : '600',
      page,
    });
    const popularKeys = new Set([...trendingWeek, ...popular].map((row) => `${row.mediaType}-${row.tmdbId}`));
    return { rows: blendWeeklyCandidates([], [fromChart(gems, (row) => row.voteAverage)], WEEKLY_CURATED_LIMIT, popularKeys) };
  });

  await attempt('family_picks', async () => {
    const params: Record<string, string> =
      mediaType === 'movie'
        ? {
            sort_by: 'popularity.desc',
            certification_country: COUNTRY,
            'certification.lte': 'PG',
            'vote_count.gte': '50',
            [dateParam(mediaType, 'gte')]: addDaysIso(today, -5 * 365),
          }
        : { sort_by: 'popularity.desc', with_genres: '10751|10762', 'vote_count.gte': '20' };
    const [page1, page2] = await Promise.all([
      fetchTmdbChart(discover, mediaType, { ...params, page: '1' }),
      fetchTmdbChart(discover, mediaType, { ...params, page: '2' }),
    ]);
    // Over-fetch: titles above PG are dropped once ratings are known.
    return { rows: blendWeeklyCandidates([], [fromChart(page1), fromChart(page2)], 40), familyOnly: true };
  });

  return { lists, failed };
}

async function buildProviderLists(
  providerIds: readonly number[],
  today: string,
): Promise<{ lists: BuiltList[]; failed: string[] }> {
  const lists: BuiltList[] = [];
  const failed: string[] = [];
  const jobs = providerIds.flatMap((providerId) => MEDIA_TYPES.map((mediaType) => ({ providerId, mediaType })));
  await mapLimit(jobs, 4, async ({ providerId, mediaType }) => {
    try {
      const params: Record<string, string> = {
        sort_by: 'popularity.desc',
        with_watch_providers: String(providerId),
        watch_region: COUNTRY,
        with_watch_monetization_types: 'flatrate|free|ads',
        'vote_count.gte': '5',
      };
      if (mediaType === 'movie') {
        params['primary_release_date.gte'] = addDaysIso(today, -180);
        params['primary_release_date.lte'] = today;
      } else {
        // Shows with an episode out in the last two months (new seasons included).
        params['air_date.gte'] = addDaysIso(today, -60);
        params['air_date.lte'] = today;
      }
      const rows = await fetchTmdbChart(mediaType === 'tv' ? '/discover/tv' : '/discover/movie', mediaType, params);
      lists.push({
        listKey: 'new_on_services',
        mediaType,
        providerId,
        rows: blendWeeklyCandidates([], [fromChart(rows)]),
      });
    } catch (err) {
      failed.push(`new_on_services/${mediaType}/${providerId}: ${err instanceof Error ? err.message.slice(0, 120) : 'failed'}`);
    }
  });
  return { lists, failed };
}


async function attachRatings(lists: readonly BuiltList[]): Promise<Map<string, string | null>> {
  const keys = new Map<string, { mediaType: WatchlistMediaType; tmdbId: number }>();
  for (const list of lists) {
    for (const row of list.rows) keys.set(`${row.mediaType}-${row.tmdbId}`, { mediaType: row.mediaType, tmdbId: row.tmdbId });
  }
  const entries = [...keys.entries()];
  const ratings = await mapLimit(entries, CERT_CONCURRENCY, ([, value]) =>
    fetchAuCertification(value.mediaType, value.tmdbId).catch(() => null),
  );
  const map = new Map<string, string | null>();
  entries.forEach(([key], index) => map.set(key, ratings[index] ?? null));
  return map;
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------

async function loadPreviousSnapshot(admin: SupabaseClient, weekOf: string) {
  const { data, error } = await admin
    .from('watchlist_weekly_entries')
    .select('week_of, list_key, media_type, provider_id, tmdb_id, rank')
    .lt('week_of', weekOf)
    .gte('week_of', addDaysIso(weekOf, -13))
    .limit(ROW_LIMIT);
  if (error) throw error;
  // Newest earlier snapshot per list wins.
  const newest = new Map<string, string>();
  for (const row of data ?? []) {
    const key = `${row.list_key}|${row.media_type}|${row.provider_id}`;
    if ((newest.get(key) ?? '') < row.week_of) newest.set(key, row.week_of);
  }
  return prevRankLookup(
    (data ?? [])
      .filter((row) => newest.get(`${row.list_key}|${row.media_type}|${row.provider_id}`) === row.week_of)
      .map((row) => ({
        listKey: row.list_key,
        mediaType: row.media_type,
        providerId: row.provider_id,
        tmdbId: row.tmdb_id,
        rank: row.rank,
      })),
  );
}

export async function runWeeklyCuratedLists(admin: SupabaseClient, now = new Date()): Promise<WeeklyCuratedResult> {
  const weekOf = perthWeekOf(now);
  const startedAt = new Date().toISOString();
  await admin.from('watchlist_weekly_runs').upsert({ week_of: weekOf, started_at: startedAt, status: 'running' });

  const [kinexus, providerIds] = await Promise.all([loadKinexusData(admin, now), loadTopProviders(admin)]);
  const built = await Promise.all([
    ...MEDIA_TYPES.map((mediaType) => buildListsForMedia(mediaType, weekOf, kinexus)),
    buildProviderLists(providerIds, weekOf),
  ]);
  const lists = built.flatMap((part) => part.lists);
  const failed = built.flatMap((part) => part.failed);

  const ratings = await attachRatings(lists);
  const prevRank = await loadPreviousSnapshot(admin, weekOf);

  const inserts: EntryInsert[] = [];
  for (const list of lists) {
    let rows = list.rows;
    if (list.familyOnly) {
      rows = rows.filter((row) => {
        const cert = normalizeAuCertification(ratings.get(`${row.mediaType}-${row.tmdbId}`));
        return cert === 'G' || cert === 'PG';
      });
    }
    rows.slice(0, WEEKLY_CURATED_LIMIT).forEach((row, index) => {
      inserts.push({
        week_of: weekOf,
        list_key: list.listKey,
        media_type: list.mediaType,
        provider_id: list.providerId,
        rank: index + 1,
        tmdb_id: row.tmdbId,
        title: row.title.slice(0, 200),
        year: row.year,
        poster_path: row.posterPath,
        content_rating: ratings.get(`${row.mediaType}-${row.tmdbId}`) ?? null,
        prev_rank: prevRank(list.listKey, list.mediaType, list.providerId, row.tmdbId),
        source: row.source,
        signal: row.signal,
      });
    });
  }

  // Replace only the lists that were rebuilt, so a failed list keeps last week's rows.
  for (const list of lists) {
    const { error } = await admin
      .from('watchlist_weekly_entries')
      .delete()
      .eq('week_of', weekOf)
      .eq('list_key', list.listKey)
      .eq('media_type', list.mediaType)
      .eq('provider_id', list.providerId);
    if (error) throw error;
  }
  for (let i = 0; i < inserts.length; i += 500) {
    const { error } = await admin.from('watchlist_weekly_entries').insert(inserts.slice(i, i + 500));
    if (error) throw error;
  }
  await admin.from('watchlist_weekly_entries').delete().lt('week_of', addDaysIso(weekOf, -7 * KEEP_WEEKS));

  const result: WeeklyCuratedResult = {
    ok: failed.length === 0,
    weekOf,
    lists: lists.length,
    entries: inserts.length,
    failed,
  };
  await admin.from('watchlist_weekly_runs').upsert({
    week_of: weekOf,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    status: failed.length === 0 ? 'ok' : 'partial',
    detail: result,
  });
  return result;
}

export async function handleWeeklyCuratedRefresh(
  request: Request,
): Promise<{ status: number; body: WeeklyCuratedResult | { error: string } }> {
  if (!cronAuthorized(request)) return { status: 401, body: { error: 'Unauthorized' } };
  if (!isServiceRoleConfigured()) {
    return { status: 503, body: { error: 'Weekly curated lists are not configured' } };
  }
  try {
    const result = await runWeeklyCuratedLists(createServiceClient());
    return { status: 200, body: result };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Weekly curated lists failed';
    return { status: 500, body: { error: message.slice(0, 300) } };
  }
}
