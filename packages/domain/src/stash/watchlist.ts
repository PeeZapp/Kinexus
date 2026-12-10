import { canEditShared, canSeeShared } from '../household/access';
import type { HouseholdRole } from '../household/types';
import type { WatchlistAudience } from './ratings';
import { isWatchlistAudience, maxAudience } from './ratings';
import type {
  WatchedContext,
  WatchedScope,
  WatchedVisibility,
  WatchlistEntry,
  WatchlistItem,
  WatchlistItemStatus,
  WatchlistList,
  WatchlistListKind,
  WatchlistMediaType,
  WatchlistOfferType,
  WatchlistProvider,
  WatchlistSearchHit,
  WatchlistTitle,
  WatchlistUrlParse,
  WatchlistVisibility,
} from './types';

export const WATCHLIST_VISIBILITIES = ['household', 'private', 'people', 'global'] as const;
export const WATCHLIST_LIST_KINDS = ['custom', 'watched_family', 'watched_private'] as const;
export const WATCHED_CONTEXTS = ['alone', 'family'] as const;
export const WATCHED_VISIBILITIES = ['only_me', 'family', 'public'] as const;
export const WATCHLIST_MEDIA_TYPES = ['movie', 'tv'] as const;
export const WATCHLIST_ITEM_STATUSES = ['want', 'watching', 'watched'] as const;
export const WATCHLIST_OFFER_TYPES = ['flatrate', 'ads', 'free', 'rent', 'buy'] as const;

const VISIBILITY_SET = new Set<string>(WATCHLIST_VISIBILITIES);
const LIST_KIND_SET = new Set<string>(WATCHLIST_LIST_KINDS);
const MEDIA_SET = new Set<string>(WATCHLIST_MEDIA_TYPES);
const STATUS_SET = new Set<string>(WATCHLIST_ITEM_STATUSES);
const OFFER_SET = new Set<string>(WATCHLIST_OFFER_TYPES);

const TMDB_IMAGE = 'https://image.tmdb.org/t/p';
const PROVIDER_STALE_MS = 12 * 60 * 60 * 1000;

export function isWatchlistVisibility(value: string): value is WatchlistVisibility {
  return VISIBILITY_SET.has(value);
}

/** Share draft for watchlists (includes global). */
export function normalizeWatchlistShare(
  visibility: WatchlistVisibility,
  personIds: readonly string[],
): { visibility: WatchlistVisibility; personIds: string[] } {
  if (visibility === 'global') return { visibility: 'global', personIds: [] };
  if (visibility !== 'people') return { visibility, personIds: [] };
  return { visibility: 'people', personIds: [...new Set(personIds)] };
}

export const WATCHLIST_GLOBAL_BLURB_LIMIT = 280;
export const WATCHLIST_GLOBAL_SAMPLE_LIMIT = 4;
/** Lists with this average (or higher) count as "highly rated". */
export const WATCHLIST_GLOBAL_LIST_HIGH_SCORE = 7;

export function normalizeWatchlistBlurb(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return null;
  return trimmed.slice(0, WATCHLIST_GLOBAL_BLURB_LIMIT);
}

export function normalizeSamplePosterPaths(paths: readonly string[]): string[] {
  const unique: string[] = [];
  for (const path of paths) {
    const next = path.trim();
    if (!next || unique.includes(next)) continue;
    unique.push(next);
    if (unique.length >= WATCHLIST_GLOBAL_SAMPLE_LIMIT) break;
  }
  return unique;
}

export function watchlistGlobalPublishError(input: {
  name: string;
  blurb: string | null | undefined;
  samplePosterPaths: readonly string[];
}): string | null {
  if (!input.name.trim()) return 'Give the shared list a clear title';
  const blurb = normalizeWatchlistBlurb(input.blurb);
  if (!blurb) return 'Add a short blurb so people know what the list is about';
  if (normalizeSamplePosterPaths(input.samplePosterPaths).length < 1) {
    return 'Pick at least one sample poster for the shared shelf';
  }
  return null;
}

/** Highest audience among titles on a list (unknown titles count as 18+). */
export function listAudienceFromTitles(titles: readonly Pick<WatchlistTitle, 'audience'>[]): WatchlistAudience {
  let band: WatchlistAudience = 'all';
  for (const title of titles) {
    const next = title.audience && isWatchlistAudience(title.audience) ? title.audience : '18+';
    band = maxAudience(band, next);
  }
  return band;
}

export function isWatchlistListKind(value: string): value is WatchlistListKind {
  return LIST_KIND_SET.has(value);
}

export function isWatchedList(list: Pick<WatchlistList, 'kind'>): boolean {
  return list.kind === 'watched_family' || list.kind === 'watched_private';
}

export function watchedScope(list: Pick<WatchlistList, 'kind'>): WatchedScope | null {
  if (list.kind === 'watched_family') return 'family';
  if (list.kind === 'watched_private') return 'private';
  return null;
}

export function isWatchedContext(value: string): value is WatchedContext {
  return (WATCHED_CONTEXTS as readonly string[]).includes(value);
}

export function isWatchedVisibility(value: string): value is WatchedVisibility {
  return (WATCHED_VISIBILITIES as readonly string[]).includes(value);
}

/** Normalize watched placement. With-family cannot be only-me. Family diary is co-watch only. */
export function normalizeWatchedPlacement(input: {
  context: WatchedContext;
  visibility: WatchedVisibility;
}): { context: WatchedContext; visibility: WatchedVisibility; onFamilyList: boolean } {
  const context = input.context;
  const visibility = context === 'family' && input.visibility === 'only_me' ? 'family' : input.visibility;
  return {
    context,
    visibility,
    // Alone + family/profile stays on personal history; family list is watched-with-family only.
    onFamilyList: context === 'family',
  };
}

/** Infer sheet state from a personal history row (+ optional public flag). */
export function watchedPlacementFromItem(input: {
  withFamily: boolean;
  watchedVisibility: WatchedVisibility | null;
  published?: boolean;
}): { context: WatchedContext; visibility: WatchedVisibility } {
  const context: WatchedContext = input.withFamily ? 'family' : 'alone';
  let visibility: WatchedVisibility = input.watchedVisibility ?? (input.withFamily ? 'family' : 'only_me');
  if (input.published) visibility = 'public';
  return normalizeWatchedPlacement({ context, visibility });
}

/** Family score is the average of the scores people actually left, from 1 to 10. */
export function familyReviewAverage(scores: readonly number[]): number | null {
  const scored = scores.filter((score) => Number.isInteger(score) && score >= 1 && score <= 10);
  if (scored.length === 0) return null;
  const average = scored.reduce((sum, score) => sum + score, 0) / scored.length;
  return Math.round(average * 10) / 10;
}

export function isWatchlistMediaType(value: string): value is WatchlistMediaType {
  return MEDIA_SET.has(value);
}

export function isWatchlistItemStatus(value: string): value is WatchlistItemStatus {
  return STATUS_SET.has(value);
}

export function isWatchlistOfferType(value: string): value is WatchlistOfferType {
  return OFFER_SET.has(value);
}

export function tmdbImageUrl(
  path: string | null | undefined,
  size: 'w45' | 'w92' | 'w185' | 'w342' | 'w500' = 'w342',
): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const trimmed = path.startsWith('/') ? path : `/${path}`;
  return `${TMDB_IMAGE}/${size}${trimmed}`;
}

export function yearFromDate(value: string | null | undefined): number | null {
  const match = value?.match(/^(\d{4})/);
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1888 && year <= 2100 ? year : null;
}

export function slugToQuery(slug: string): string {
  return decodeURIComponent(slug)
    .replace(/[_+]+/g, ' ')
    .replace(/-+/g, ' ')
    .replace(/\b(19|20)\d{2}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseWatchlistUrl(raw: string): WatchlistUrlParse {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: 'invalid', reason: 'Paste a movie or series link' };
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { kind: 'invalid', reason: 'Paste a full http(s) link' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { kind: 'invalid', reason: 'Paste a full http(s) link' };
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const path = url.pathname;

  if (host === 'imdb.com' || host.endsWith('.imdb.com')) {
    if (/\/list\//i.test(path) || /\/user\/[^/]+\/(watchlist|ratings|lists)/i.test(path) || /\/chart\//i.test(path)) {
      return { kind: 'list', source: 'IMDb' };
    }
    const title = path.match(/\/title\/(tt\d+)/i);
    if (title?.[1]) return { kind: 'imdb', imdbId: title[1].toLowerCase() };
    return { kind: 'invalid', reason: 'That IMDb link is not a movie or series page' };
  }

  if (host === 'themoviedb.org' || host.endsWith('.themoviedb.org')) {
    if (/\/list\//.test(path) || /\/u\//.test(path)) return { kind: 'list', source: 'TMDB' };
    const movie = path.match(/\/movie\/(\d+)/);
    if (movie?.[1]) return { kind: 'tmdb', mediaType: 'movie', tmdbId: Number(movie[1]) };
    const tv = path.match(/\/tv\/(\d+)/);
    if (tv?.[1]) return { kind: 'tmdb', mediaType: 'tv', tmdbId: Number(tv[1]) };
    return { kind: 'invalid', reason: 'That TMDB link is not a movie or series page' };
  }

  if (host === 'rottentomatoes.com' || host.endsWith('.rottentomatoes.com')) {
    if (/\/browse\//.test(path) || /\/showtimes/.test(path) || /\/top-/.test(path) || path === '/' || path === '') {
      return { kind: 'list', source: 'Rotten Tomatoes' };
    }
    const movie = path.match(/\/m\/([^/]+)/);
    if (movie?.[1]) return { kind: 'search', query: slugToQuery(movie[1]), source: 'Rotten Tomatoes' };
    const tv = path.match(/\/tv\/([^/]+)/);
    if (tv?.[1]) return { kind: 'search', query: slugToQuery(tv[1]), source: 'Rotten Tomatoes' };
    return { kind: 'invalid', reason: 'That Rotten Tomatoes link is not a movie or series page' };
  }

  if (host === 'letterboxd.com' || host.endsWith('.letterboxd.com')) {
    if (/\/list\//.test(path) || /\/watchlist\/?/.test(path) || /\/films\/?$/.test(path)) {
      return { kind: 'list', source: 'Letterboxd' };
    }
    const film = path.match(/\/film\/([^/]+)/);
    if (film?.[1]) return { kind: 'search', query: slugToQuery(film[1]), source: 'Letterboxd' };
    return { kind: 'invalid', reason: 'That Letterboxd link is not a film page' };
  }

  if (host === 'justwatch.com' || host.endsWith('.justwatch.com')) {
    const movie = path.match(/\/movie\/([^/]+)/);
    if (movie?.[1]) return { kind: 'search', query: slugToQuery(movie[1]), source: 'JustWatch' };
    const tv = path.match(/\/tv-show\/([^/]+)/);
    if (tv?.[1]) return { kind: 'search', query: slugToQuery(tv[1]), source: 'JustWatch' };
    return { kind: 'list', source: 'JustWatch' };
  }

  if (host.endsWith('wikipedia.org')) {
    const wiki = path.match(/\/wiki\/([^/]+)/);
    if (wiki?.[1]) {
      const query = decodeURIComponent(wiki[1])
        .replace(/_/g, ' ')
        .replace(/\s*\([^)]*\)\s*/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (query) return { kind: 'search', query, source: 'Wikipedia' };
    }
  }

  if (host === 'trakt.tv' || host.endsWith('.trakt.tv')) {
    if (/\/users\/.+\/(lists|watchlist)/.test(path)) return { kind: 'list', source: 'Trakt' };
    const movie = path.match(/\/movies\/([^/]+)/);
    if (movie?.[1]) return { kind: 'search', query: slugToQuery(movie[1]), source: 'Trakt' };
    const show = path.match(/\/shows\/([^/]+)/);
    if (show?.[1]) return { kind: 'search', query: slugToQuery(show[1]), source: 'Trakt' };
  }

  return {
    kind: 'invalid',
    reason: 'Paste an IMDb, TMDB, Rotten Tomatoes, Letterboxd, or JustWatch title link',
  };
}

export function watchlistListError(parse: WatchlistUrlParse): string | null {
  if (parse.kind !== 'list') return null;
  return `${parse.source} lists can’t be imported. Open a single movie or series page and paste that link.`;
}

export function watchlistVisibilityLabel(visibility: WatchlistVisibility): string {
  if (visibility === 'private') return 'Private';
  if (visibility === 'people') return 'Shared';
  if (visibility === 'global') return 'Everyone';
  return 'Household';
}

export function mediaTypeLabel(mediaType: WatchlistMediaType): string {
  return mediaType === 'tv' ? 'Series' : 'Movie';
}

export function itemStatusLabel(status: WatchlistItemStatus): string {
  if (status === 'watching') return 'Watching';
  if (status === 'watched') return 'Watched';
  return 'Want to watch';
}

export function offerTypeLabel(offerType: WatchlistOfferType): string {
  if (offerType === 'flatrate') return 'Stream';
  if (offerType === 'ads') return 'With ads';
  if (offerType === 'free') return 'Free';
  if (offerType === 'rent') return 'Rent';
  if (offerType === 'buy') return 'Buy';
  return offerType;
}

export function titleYearLabel(title: Pick<WatchlistSearchHit, 'title' | 'year' | 'mediaType'>): string {
  const kind = mediaTypeLabel(title.mediaType);
  return title.year ? `${title.title} (${title.year}) · ${kind}` : `${title.title} · ${kind}`;
}

export function canViewWatchlist(
  list: WatchlistList,
  opts: { role: HouseholdRole | null; userId: string | null; personId: string | null },
): boolean {
  if (list.visibility === 'global') return Boolean(opts.userId);
  return canSeeShared({
    role: opts.role,
    userId: opts.userId,
    personId: opts.personId,
    createdBy: list.createdBy,
    visibility: list.visibility,
    personIds: list.personIds,
  });
}

export function canManageWatchlist(
  list: WatchlistList,
  opts: { role: HouseholdRole | null; userId: string | null; personId: string | null },
): boolean {
  const visibility = list.visibility === 'global' ? 'household' : list.visibility;
  return canEditShared(
    {
      role: opts.role,
      userId: opts.userId,
      personId: opts.personId,
      createdBy: list.createdBy,
      visibility,
      personIds: list.personIds,
    },
    true,
  );
}

export function watchlistEntries(
  lists: readonly WatchlistList[],
  titles: readonly WatchlistTitle[],
  items: readonly WatchlistItem[],
): WatchlistEntry[] {
  const listsById = new Map(lists.map((list) => [list.id, list]));
  const titlesById = new Map(titles.map((title) => [title.id, title]));
  const entries: WatchlistEntry[] = [];
  for (const item of items) {
    const list = listsById.get(item.listId);
    const title = titlesById.get(item.titleId);
    if (!list || !title) continue;
    entries.push({ item, list, title });
  }
  return entries.sort((a, b) => b.item.addedAt.localeCompare(a.item.addedAt));
}

export function filterWatchlistEntries(
  entries: readonly WatchlistEntry[],
  opts: {
    listId?: string | null;
    status?: WatchlistItemStatus | null;
    mediaType?: WatchlistMediaType | null;
    providerId?: number | null;
    search?: string;
  },
): WatchlistEntry[] {
  const q = opts.search?.trim().toLowerCase() ?? '';
  return entries.filter((entry) => {
    if (opts.listId && entry.list.id !== opts.listId) return false;
    if (opts.status && entry.item.status !== opts.status) return false;
    if (opts.mediaType && entry.title.mediaType !== opts.mediaType) return false;
    if (
      opts.providerId != null &&
      !entry.title.providers.some((provider) => provider.providerId === opts.providerId)
    ) {
      return false;
    }
    if (!q) return true;
    const hay = [entry.title.title, entry.title.overview, entry.list.name, entry.item.notes]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

export type WatchlistProviderOption = {
  providerId: number;
  providerName: string;
  logoPath: string | null;
};

/** Unique streaming services available across entries (subscription / ads / free). */
export function watchlistProviderOptions(entries: readonly WatchlistEntry[]): WatchlistProviderOption[] {
  const map = new Map<number, WatchlistProviderOption & { displayPriority: number }>();
  for (const entry of entries) {
    for (const provider of entry.title.providers) {
      if (provider.offerType !== 'flatrate' && provider.offerType !== 'ads' && provider.offerType !== 'free') {
        continue;
      }
      const existing = map.get(provider.providerId);
      if (!existing || provider.displayPriority < existing.displayPriority) {
        map.set(provider.providerId, {
          providerId: provider.providerId,
          providerName: provider.providerName,
          logoPath: provider.logoPath,
          displayPriority: provider.displayPriority,
        });
      }
    }
  }
  return [...map.values()]
    .sort((a, b) => a.displayPriority - b.displayPriority || a.providerName.localeCompare(b.providerName))
    .map(({ providerId, providerName, logoPath }) => ({ providerId, providerName, logoPath }));
}

export function providersAreStale(
  title: Pick<WatchlistTitle, 'providersFetchedAt' | 'providersCountry'>,
  country: string,
  now = Date.now(),
): boolean {
  if (!title.providersFetchedAt) return true;
  if ((title.providersCountry ?? '').toUpperCase() !== country.toUpperCase()) return true;
  const fetched = Date.parse(title.providersFetchedAt);
  if (!Number.isFinite(fetched)) return true;
  return now - fetched > PROVIDER_STALE_MS;
}

export type WatchlistProviderGroup = {
  offerType: WatchlistOfferType;
  label: string;
  providers: WatchlistProvider[];
};

const OFFER_ORDER: WatchlistOfferType[] = ['flatrate', 'ads', 'free', 'rent', 'buy'];

export function groupWatchlistProviders(providers: readonly WatchlistProvider[]): WatchlistProviderGroup[] {
  const groups: WatchlistProviderGroup[] = [];
  for (const offerType of OFFER_ORDER) {
    const rows = providers
      .filter((provider) => provider.offerType === offerType)
      .slice()
      .sort((a, b) => a.displayPriority - b.displayPriority || a.providerName.localeCompare(b.providerName));
    if (rows.length === 0) continue;
    groups.push({ offerType, label: offerTypeLabel(offerType), providers: rows });
  }
  return groups;
}

export function streamingSummary(providers: readonly WatchlistProvider[]): string {
  const stream = providers
    .filter((provider) => provider.offerType === 'flatrate' || provider.offerType === 'ads' || provider.offerType === 'free')
    .slice()
    .sort((a, b) => a.displayPriority - b.displayPriority);
  const unique: string[] = [];
  for (const provider of stream) {
    if (!unique.includes(provider.providerName)) unique.push(provider.providerName);
  }
  if (unique.length === 0) {
    const rentBuy = providers.filter((provider) => provider.offerType === 'rent' || provider.offerType === 'buy');
    if (rentBuy.length > 0) return 'Rent or buy';
    return 'No streaming listed';
  }
  if (unique.length <= 2) return unique.join(' · ');
  return `${unique[0]} · ${unique[1]} +${unique.length - 2}`;
}

export function parseStoredProviders(value: unknown): WatchlistProvider[] {
  if (!Array.isArray(value)) return [];
  const out: WatchlistProvider[] = [];
  const seen = new Set<string>();
  for (const row of value) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const rec = row as Record<string, unknown>;
    const offerRaw = String(rec.offer_type ?? rec.offerType ?? '');
    if (!isWatchlistOfferType(offerRaw)) continue;
    const providerId = Number(rec.provider_id ?? rec.providerId);
    const providerName = String(rec.provider_name ?? rec.providerName ?? '').trim();
    if (!Number.isInteger(providerId) || providerId <= 0 || !providerName) continue;
    const key = `${offerRaw}:${providerId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const logoRaw = rec.logo_path ?? rec.logoPath;
    const priority = Number(rec.display_priority ?? rec.displayPriority);
    out.push({
      offerType: offerRaw,
      providerId,
      providerName: providerName.slice(0, 80),
      logoPath: typeof logoRaw === 'string' && logoRaw.trim() ? logoRaw.trim() : null,
      displayPriority: Number.isFinite(priority) ? priority : 99,
    });
  }
  return out;
}

export function serializeWatchlistProviders(providers: readonly WatchlistProvider[]): {
  offer_type: WatchlistOfferType;
  provider_id: number;
  provider_name: string;
  logo_path: string | null;
  display_priority: number;
}[] {
  return providers.map((provider) => ({
    offer_type: provider.offerType,
    provider_id: provider.providerId,
    provider_name: provider.providerName,
    logo_path: provider.logoPath,
    display_priority: provider.displayPriority,
  }));
}

export type WatchlistVideoCandidate = {
  key?: string | null;
  site?: string | null;
  type?: string | null;
  official?: boolean | null;
  name?: string | null;
  iso_639_1?: string | null;
};

/** Prefer an official English YouTube trailer; fall back to teaser/clip. */
export function pickYoutubeTrailerUrl(videos: readonly WatchlistVideoCandidate[]): string | null {
  const youtube = videos.filter(
    (video) =>
      (video.site ?? '').toLowerCase() === 'youtube' &&
      typeof video.key === 'string' &&
      /^[\w-]{6,}$/.test(video.key.trim()),
  );
  if (youtube.length === 0) return null;

  const score = (video: WatchlistVideoCandidate): number => {
    const type = (video.type ?? '').toLowerCase();
    let value = 0;
    if (type === 'trailer') value += 100;
    else if (type === 'teaser') value += 60;
    else if (type === 'clip') value += 30;
    if (video.official) value += 20;
    if ((video.iso_639_1 ?? '').toLowerCase() === 'en') value += 10;
    if (/official/i.test(video.name ?? '')) value += 5;
    return value;
  };

  const best = youtube.slice().sort((a, b) => score(b) - score(a))[0];
  if (!best?.key) return null;
  return `https://www.youtube.com/watch?v=${best.key.trim()}`;
}
