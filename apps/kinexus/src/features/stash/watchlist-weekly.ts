import { useEffect, useState } from 'react';

import {
  addDaysIso,
  isWeeklyCuratedKey,
  type WatchlistMediaType,
  type WeeklyCuratedEntry,
} from '@kinexus/domain';

import { supabase } from '@/src/lib/supabase';

type WeeklyRow = {
  week_of: string;
  list_key: string;
  media_type: string;
  provider_id: number;
  rank: number;
  tmdb_id: number;
  title: string;
  year: number | null;
  poster_path: string | null;
  content_rating: string | null;
  prev_rank: number | null;
  source: string;
};

function entryFromRow(row: WeeklyRow): WeeklyCuratedEntry | null {
  if (!isWeeklyCuratedKey(row.list_key)) return null;
  if (row.media_type !== 'movie' && row.media_type !== 'tv') return null;
  return {
    weekOf: row.week_of,
    listKey: row.list_key,
    mediaType: row.media_type as WatchlistMediaType,
    providerId: row.provider_id,
    rank: row.rank,
    tmdbId: row.tmdb_id,
    title: row.title,
    year: row.year,
    posterPath: row.poster_path,
    contentRating: row.content_rating,
    prevRank: row.prev_rank,
    source: row.source === 'kinexus' ? 'kinexus' : 'tmdb',
  };
}

/**
 * Latest weekly snapshot for each list. Reads the last two weeks so a list the
 * job could not rebuild this week still shows last week's titles.
 */
export async function fetchWeeklyCuratedEntries(): Promise<WeeklyCuratedEntry[]> {
  if (!supabase) return [];
  const { data: latest, error: latestError } = await supabase
    .from('watchlist_weekly_entries')
    .select('week_of')
    .order('week_of', { ascending: false })
    .limit(1);
  if (latestError) throw new Error(latestError.message);
  const newestWeek = latest?.[0]?.week_of as string | undefined;
  if (!newestWeek) return [];

  const { data, error } = await supabase
    .from('watchlist_weekly_entries')
    .select(
      'week_of, list_key, media_type, provider_id, rank, tmdb_id, title, year, poster_path, content_rating, prev_rank, source',
    )
    .gte('week_of', addDaysIso(newestWeek, -13))
    .order('week_of', { ascending: false })
    .order('rank', { ascending: true })
    .limit(5000);
  if (error) throw new Error(error.message);

  const newestPerList = new Map<string, string>();
  const entries: WeeklyCuratedEntry[] = [];
  for (const row of (data ?? []) as WeeklyRow[]) {
    const entry = entryFromRow(row);
    if (!entry) continue;
    const key = `${entry.listKey}|${entry.mediaType}|${entry.providerId}`;
    const newest = newestPerList.get(key);
    if (newest == null) newestPerList.set(key, entry.weekOf);
    else if (newest !== entry.weekOf) continue;
    entries.push(entry);
  }
  return entries;
}

/** Weekly entries for the Curated tab; empty until the weekly job has run once. */
export function useWeeklyCuratedEntries(enabled: boolean): readonly WeeklyCuratedEntry[] {
  const [entries, setEntries] = useState<readonly WeeklyCuratedEntry[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetchWeeklyCuratedEntries()
      .then((rows) => {
        if (!cancelled) setEntries(rows);
      })
      .catch(() => {
        // The pinned lists are extra; the hand-picked shelves still show.
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return entries;
}
