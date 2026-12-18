import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import {
  canManageWatchlist,
  buildWeeklyCuratedLists,
  canViewAudience,
  curatedWatchlistById,
  curatedWatchlistsForAudience,
  familyReviewAverage,
  filterWatchlistEntries,
  isWatchedList,
  parseWatchlistUrl,
  tmdbImageUrl,
  watchedPlacementFromItem,
  watchedScope,
  watchlistRecommendSeeds,
  watchlistEntries,
  watchlistListError,
  watchlistProviderOptions,
  searchCuratedWatchlists,
  watchlistVisibilityLabel,
  type WatchedContext,
  type WatchedVisibility,
  type WatchlistEntry,
  type WatchlistItemStatus,
  type HouseholdPerson,
  type WatchlistList,
  type WatchlistMediaType,
  type WatchlistSearchHit,
} from '@kinexus/domain';

import { ErrorText } from '@/src/features/household/ui';
import { LoadingState } from '@/src/features/shell/states';
import { buildShareUrl } from '@/src/features/share/share-url';
import { sharePreview } from '@/src/features/share/link-share';
import { WatchlistDesktop, type WatchlistLayoutProps } from '@/src/features/stash/watchlist/WatchlistDesktop';
import { useWeeklyCuratedEntries } from '@/src/features/stash/watchlist-weekly';
import type { WatchlistHomeTab } from '@/src/features/stash/watchlist/WatchlistHome';
import { WatchlistMobile } from '@/src/features/stash/watchlist/WatchlistMobile';
import { WatchlistProviderToggle } from '@/src/features/stash/watchlist/WatchlistProviderToggle';
import type { WatchlistCardReview, WatchlistListCardModel } from '@/src/features/stash/watchlist/WatchlistShared';
import { IdeasSheet, type WatchlistIdeaSource, type WatchlistIdeasMode } from '@/src/features/stash/watchlist/IdeasSheet';
import { useWatchlistCatalogProvider } from '@/src/features/stash/watchlist-provider-switch';
import {
  EMPTY_STREAMING_PREFS,
  loadWatchlistStreamingPrefs,
  type WatchlistStreamingPrefs,
} from '@/src/features/stash/watchlist-prefs';
import {
  AddTitleSheet,
  AddWatchlistSheet,
  CuratedTitleSheet,
  LookupSheet,
  TitleSheet,
  WatchlistSettingsSheet,
} from '@/src/features/stash/watchlist/sheets';
import { GlobalListSheet } from '@/src/features/stash/watchlist/GlobalSocial';
import { WatchedSheet } from '@/src/features/stash/watchlist/WatchedSheet';
import { removePublicWatched, saveGlobalReview, deleteGlobalReviewForTitle, upsertPublicWatched, isTitleOnPublicProfile, clearPublicWatchedScore } from '@/src/features/stash/watchlist-social';
import type { ListShareDraft } from '@/src/features/stash/use-stash-sync';
import { useWatchlistSync, watchlistActionError } from '@/src/features/stash/use-watchlist-sync';
import {
  resolveWatchlistLink,
  searchWatchlistWithPeople,
  type WatchlistPersonHit,
  type WatchlistSearchHitWithRole,
} from '@/src/features/stash/watchlist-api';
import { ListExportSheet } from '@/src/features/lists/ListExportSheet';
import { ListImportWizard } from '@/src/features/lists/ListImportWizard';
import {
  asWatchlistHit,
  watchlistDedupe,
  watchlistExportInput,
  type ListImportWriters,
} from '@/src/features/lists/list-io-adapters';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { supabase } from '@/src/lib/supabase';
import { ShareInboxTray } from '@/src/features/share/ShareInboxTray';
import { useShareInbox, type ShareInboxItem } from '@/src/features/share/use-share-inbox';

function toListCard(
  list: WatchlistList,
  entries: readonly WatchlistEntry[],
): WatchlistListCardModel {
  const listEntries = entries.filter((entry) => entry.list.id === list.id);
  const cover = listEntries.find((entry) => entry.title.posterPath)?.title.posterPath ?? null;
  return {
    id: list.id,
    name: list.name,
    coverUrl: tmdbImageUrl(cover, 'w342'),
    itemCount: listEntries.length,
    shareLabel: watchlistVisibilityLabel(list.visibility),
    isPrivate: list.visibility === 'private',
  };
}

function selfAdultId(
  people: readonly HouseholdPerson[],
  userId: string | null | undefined,
  displayName: string | null | undefined,
) {
  const linkedAdult = people.find((person) => userId && person.userId === userId && person.personType !== 'child');
  if (linkedAdult) return linkedAdult.id;
  const name = displayName?.trim().toLowerCase();
  if (!name) return null;
  return (
    people.find((person) => person.personType !== 'child' && person.name.trim().toLowerCase() === name)?.id ?? null
  );
}

export function WatchlistScreen() {
  const { mode } = useExperienceMode();
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{
    shareUrl?: string | string[];
    listId?: string | string[];
    titleId?: string | string[];
    globalListId?: string | string[];
  }>();
  const shareUrl = typeof params.shareUrl === 'string' ? params.shareUrl : params.shareUrl?.[0] ?? null;
  const shareListId = typeof params.listId === 'string' ? params.listId : params.listId?.[0] ?? null;
  const deepTitleId = typeof params.titleId === 'string' ? params.titleId : params.titleId?.[0] ?? null;
  const deepGlobalListId =
    typeof params.globalListId === 'string' ? params.globalListId : params.globalListId?.[0] ?? null;
  const shareHandled = useRef(false);
  const [pendingTitleId, setPendingTitleId] = useState<string | null>(null);
  const { people, role, activeHousehold, refresh } = useHousehold();
  const selfName = user?.displayName?.trim() || 'You';
  const selfId = selfAdultId(people, user?.id, selfName);
  const personId = selfId;
  const watchlist = useWatchlistSync();
  const { previewOnly } = useWatchlistCatalogProvider();
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogHits, setCatalogHits] = useState<WatchlistSearchHitWithRole[]>([]);
  const [catalogSearching, setCatalogSearching] = useState(false);
  const [catalogMessage, setCatalogMessage] = useState<string | null>(null);
  const [catalogSourceUrl, setCatalogSourceUrl] = useState<string | null>(null);
  const [catalogPeople, setCatalogPeople] = useState<WatchlistPersonHit[]>([]);
  const [catalogPersonId, setCatalogPersonId] = useState<number | null>(null);
  const [catalogPersonName, setCatalogPersonName] = useState<string | null>(null);
  const [catalogPersonPick, setCatalogPersonPick] = useState<number | null>(null);
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [homeTab, setHomeTab] = useState<WatchlistHomeTab>('lists');
  const [watchedFacet, setWatchedFacet] = useState<'all' | 'family' | 'hidden' | null>(null);
  const [watchedMediaType, setWatchedMediaType] = useState<WatchlistMediaType | null>(null);
  const [status, setStatus] = useState<WatchlistItemStatus | null>(null);
  const [mediaType, setMediaType] = useState<WatchlistMediaType | null>(null);
  const [providerId, setProviderId] = useState<number | null>(null);
  const [addList, setAddList] = useState(false);
  const [addTitle, setAddTitle] = useState(false);
  const [sorting, setSorting] = useState<ShareInboxItem | null>(null);
  const shareInbox = useShareInbox('watchlist');
  const [ideasMode, setIdeasMode] = useState<WatchlistIdeasMode | null>(null);
  const [streaming, setStreaming] = useState<WatchlistStreamingPrefs>(EMPTY_STREAMING_PREFS);
  const [curatedQuery, setCuratedQuery] = useState('');
  const [curatedMediaType, setCuratedMediaType] = useState<WatchlistMediaType>('tv');
  const [curatedId, setCuratedId] = useState<string | null>(null);
  const [curatedHit, setCuratedHit] = useState<WatchlistSearchHit | null>(null);
  const [lookupOpen, setLookupOpen] = useState(false);
  const lookupReturn = useRef(false);
  const [globalListId, setGlobalListId] = useState<string | null>(null);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameShare, setRenameShare] = useState<ListShareDraft>({ visibility: 'household', personIds: [] });
  const [renamePublish, setRenamePublish] = useState({ blurb: '', samplePosterPaths: [] as string[] });
  const [linkShareBusy, setLinkShareBusy] = useState(false);
  const [linkShareError, setLinkShareError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [watchedQuery, setWatchedQuery] = useState('');
  const [watchedHits, setWatchedHits] = useState<WatchlistSearchHitWithRole[]>([]);
  const [watchedSearching, setWatchedSearching] = useState(false);
  const [watchedMessage, setWatchedMessage] = useState<string | null>(null);
  const [watchedSourceUrl, setWatchedSourceUrl] = useState<string | null>(null);
  const [watchedPeople, setWatchedPeople] = useState<WatchlistPersonHit[]>([]);
  const [watchedPersonId, setWatchedPersonId] = useState<number | null>(null);
  const [watchedPersonName, setWatchedPersonName] = useState<string | null>(null);
  const [watchedPersonPick, setWatchedPersonPick] = useState<number | null>(null);
  const [watchedDraft, setWatchedDraft] = useState<{
    hit: WatchlistSearchHit;
    sourceUrl: string | null;
    sourceItemId: string | null;
    queueListId: string | null;
    preferContext: WatchedContext | null;
    preferVisibility: WatchedVisibility | null;
  } | null>(null);
  const [watchedPublished, setWatchedPublished] = useState<boolean | null>(null);
  const [ownPublicReview, setOwnPublicReview] = useState<{
    score: number;
    body: string | null;
    updatedAt: string;
  } | null>(null);
  const [profileKnown, setProfileKnown] = useState(false);
  const [socialRefresh, setSocialRefresh] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    setOwnPublicReview(null);
    setProfileKnown(false);
  }, [openItemId]);

  useEffect(() => {
    if (!watchedDraft || !watchlist.userId) {
      setWatchedPublished(null);
      return;
    }
    let cancelled = false;
    setWatchedPublished(null);
    void isTitleOnPublicProfile({
      userId: watchlist.userId,
      tmdbId: watchedDraft.hit.tmdbId,
      mediaType: watchedDraft.hit.mediaType,
    })
      .then((on) => {
        if (!cancelled) setWatchedPublished(on);
      })
      .catch(() => {
        if (!cancelled) setWatchedPublished(null);
      });
    return () => {
      cancelled = true;
    };
  }, [watchedDraft, watchlist.userId]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      let cancelled = false;
      void loadWatchlistStreamingPrefs(user)
        .then((prefs) => {
          if (!cancelled) setStreaming(prefs);
        })
        .catch(() => {
          if (!cancelled) setStreaming(EMPTY_STREAMING_PREFS);
        });
      return () => {
        cancelled = true;
      };
    }, [user]),
  );

  const entries = useMemo(
    () => watchlistEntries(watchlist.lists, watchlist.titles, watchlist.items),
    [watchlist.items, watchlist.lists, watchlist.titles],
  );

  const customLists = useMemo(
    () => watchlist.lists.filter((list) => !isWatchedList(list)),
    [watchlist.lists],
  );
  const familyList = watchlist.lists.find((list) => list.kind === 'watched_family') ?? null;
  const privateList =
    watchlist.lists.find((list) => list.kind === 'watched_private' && list.createdBy === watchlist.userId) ??
    watchlist.lists.find((list) => list.kind === 'watched_private') ??
    null;

  const listCards = useMemo(
    () =>
      customLists
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((list) => toListCard(list, entries)),
    [customLists, entries],
  );

  const watchedCards = useMemo(() => {
    const byMedia = (rows: readonly WatchlistEntry[]) =>
      watchedMediaType ? rows.filter((entry) => entry.title.mediaType === watchedMediaType) : rows;
    const historyAll = privateList ? entries.filter((entry) => entry.list.id === privateList.id) : [];
    const historyRows = byMedia(historyAll);
    const withFamilyTitleIds = new Set(
      historyAll.filter((entry) => entry.item.withFamily).map((entry) => entry.title.id),
    );
    // Family diary = co-watched only. Alone titles may still sit on the family list from older writes.
    const familyRows = byMedia(
      familyList
        ? entries.filter((entry) => {
            if (entry.list.id !== familyList.id) return false;
            const mine = historyAll.find((row) => row.title.id === entry.title.id);
            if (mine) return mine.item.withFamily;
            return withFamilyTitleIds.has(entry.title.id) || entry.item.withFamily;
          })
        : [],
    );
    const hiddenRows = historyRows.filter((entry) => entry.item.watchedVisibility === 'only_me');
    function card(
      id: string,
      name: string,
      rows: readonly WatchlistEntry[],
      shareLabel: string,
      isPrivate = false,
    ): WatchlistListCardModel {
      const cover = rows.find((entry) => entry.title.posterPath)?.title.posterPath ?? null;
      return {
        id,
        name,
        coverUrl: tmdbImageUrl(cover, 'w342'),
        itemCount: rows.length,
        shareLabel,
        isPrivate,
      };
    }
    return [
      card(privateList?.id ?? 'watched', 'Watched', historyRows, 'You'),
      card(familyList?.id ?? 'family', 'Family', familyRows, 'Family'),
      card('hidden', 'Hidden', hiddenRows, 'Only you', true),
    ];
  }, [entries, familyList, privateList, watchedMediaType]);

  const providerScope = useMemo(
    () =>
      filterWatchlistEntries(entries, {
        listId: selectedListId,
        status,
        mediaType,
      }),
    [entries, mediaType, selectedListId, status],
  );
  const providerOptions = useMemo(() => watchlistProviderOptions(providerScope), [providerScope]);
  const visible = useMemo(() => {
    if (!selectedListId) return [];
    const rows = filterWatchlistEntries(entries, {
      listId: selectedListId,
      status,
      mediaType,
      providerId,
      search: catalogQuery,
    });
    if (watchedFacet === 'hidden') {
      return rows.filter((entry) => entry.item.watchedVisibility === 'only_me');
    }
    if (watchedFacet === 'family') {
      const historyByTitle = new Map(
        privateList
          ? entries
              .filter((entry) => entry.list.id === privateList.id)
              .map((entry) => [entry.title.id, entry] as const)
          : [],
      );
      return rows.filter((entry) => {
        const mine = historyByTitle.get(entry.title.id);
        if (mine) return mine.item.withFamily;
        return entry.item.withFamily;
      });
    }
    return rows;
  }, [
    catalogQuery,
    entries,
    mediaType,
    privateList,
    providerId,
    selectedListId,
    status,
    watchedFacet,
  ]);

  const onListKeys = useMemo(() => {
    const keys = new Set<string>();
    const listIds = selectedListId
      ? new Set([selectedListId])
      : new Set(customLists.map((list) => list.id));
    for (const entry of entries) {
      if (!listIds.has(entry.list.id)) continue;
      keys.add(`${entry.title.mediaType}-${entry.title.tmdbId}`);
    }
    return keys;
  }, [customLists, entries, selectedListId]);
  const homeListMatches = useMemo(() => {
    if (selectedListId) return [];
    const q = catalogQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const seen = new Set<string>();
    const matches: WatchlistEntry[] = [];
    for (const entry of entries) {
      if (isWatchedList(entry.list)) continue;
      if (!entry.title.title.toLowerCase().includes(q)) continue;
      const key = `${entry.list.id}:${entry.title.mediaType}-${entry.title.tmdbId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      matches.push(entry);
      if (matches.length >= 12) break;
    }
    return matches;
  }, [catalogQuery, entries, selectedListId]);
  const weeklyEntries = useWeeklyCuratedEntries(homeTab === 'curated');
  const weeklyLists = useMemo(
    () =>
      (['movie', 'tv'] as const).flatMap((media) =>
        buildWeeklyCuratedLists({
          entries: weeklyEntries,
          mediaType: media,
          allowedAudience: watchlist.allowedAudience,
          providerIds: streaming.providerIds,
        }),
      ),
    [weeklyEntries, watchlist.allowedAudience, streaming.providerIds],
  );
  const curatedSavedKeys = useMemo(() => {
    const listIds = new Set(customLists.map((list) => list.id));
    const keys = new Set<string>();
    for (const entry of entries) {
      if (!listIds.has(entry.list.id)) continue;
      keys.add(`${entry.title.mediaType}-${entry.title.tmdbId}`);
    }
    return keys;
  }, [customLists, entries]);
  const curatedHitSavedIds = useMemo(() => {
    const ids = new Set<string>();
    if (!curatedHit) return ids;
    for (const entry of entries) {
      if (entry.title.mediaType !== curatedHit.mediaType || entry.title.tmdbId !== curatedHit.tmdbId) continue;
      if (isWatchedList(entry.list)) continue;
      ids.add(entry.list.id);
    }
    return ids;
  }, [curatedHit, entries]);

  useEffect(() => {
    const trimmed = catalogQuery.trim();
    if (trimmed.length < 2) {
      setCatalogHits([]);
      setCatalogSearching(false);
      setCatalogMessage(null);
      setCatalogSourceUrl(null);
      setCatalogPeople([]);
      setCatalogPersonId(null);
      setCatalogPersonName(null);
      setCatalogPersonPick(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        setCatalogSearching(true);
        setCatalogMessage(null);
        try {
          const isLink = /^https?:\/\//i.test(trimmed);
          if (isLink) {
            const listError = watchlistListError(parseWatchlistUrl(trimmed));
            if (listError) {
              if (!cancelled) {
                setCatalogHits([]);
                setCatalogSourceUrl(null);
                setCatalogPeople([]);
                setCatalogPersonId(null);
                setCatalogPersonName(null);
                setCatalogMessage(listError);
              }
              return;
            }
            const results = await resolveWatchlistLink(trimmed, watchlist.country);
            if (cancelled) return;
            setCatalogHits(results);
            setCatalogSourceUrl(trimmed);
            setCatalogPeople([]);
            setCatalogPersonId(null);
            setCatalogPersonName(null);
            setCatalogMessage(results.length === 0 ? 'No titles matched. Try a shorter name or a year.' : null);
            return;
          }
          const payload = await searchWatchlistWithPeople(trimmed, watchlist.country, {
            personId: catalogPersonPick,
          });
          if (cancelled) return;
          setCatalogHits(payload.results);
          setCatalogSourceUrl(null);
          setCatalogPeople(payload.people);
          setCatalogPersonId(payload.personId);
          setCatalogPersonName(payload.personName);
          setCatalogMessage(
            payload.results.length === 0
              ? 'No titles matched. Try a movie, a year, or a person\'s name.'
              : null,
          );
        } catch (err) {
          if (cancelled) return;
          setCatalogHits([]);
          setCatalogSourceUrl(null);
          setCatalogPeople([]);
          setCatalogPersonId(null);
          setCatalogPersonName(null);
          setCatalogMessage(err instanceof Error ? err.message : 'Search failed');
        } finally {
          if (!cancelled) setCatalogSearching(false);
        }
      })();
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [catalogQuery, catalogPersonPick, watchlist.country]);

  useEffect(() => {
    const trimmed = watchedQuery.trim();
    if (selectedListId || trimmed.length < 2) {
      setWatchedHits([]);
      setWatchedSearching(false);
      setWatchedMessage(null);
      setWatchedSourceUrl(null);
      setWatchedPeople([]);
      setWatchedPersonId(null);
      setWatchedPersonName(null);
      setWatchedPersonPick(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        setWatchedSearching(true);
        setWatchedMessage(null);
        try {
          const isLink = /^https?:\/\//i.test(trimmed);
          if (isLink) {
            const listError = watchlistListError(parseWatchlistUrl(trimmed));
            if (listError) {
              if (!cancelled) {
                setWatchedHits([]);
                setWatchedSourceUrl(null);
                setWatchedPeople([]);
                setWatchedPersonId(null);
                setWatchedPersonName(null);
                setWatchedMessage(listError);
              }
              return;
            }
            const results = await resolveWatchlistLink(trimmed, watchlist.country);
            if (cancelled) return;
            setWatchedHits(results);
            setWatchedSourceUrl(trimmed);
            setWatchedPeople([]);
            setWatchedPersonId(null);
            setWatchedPersonName(null);
            setWatchedMessage(results.length === 0 ? 'No titles matched. Try a shorter name or a year.' : null);
            return;
          }
          const payload = await searchWatchlistWithPeople(trimmed, watchlist.country, {
            personId: watchedPersonPick,
          });
          if (cancelled) return;
          setWatchedHits(payload.results);
          setWatchedSourceUrl(null);
          setWatchedPeople(payload.people);
          setWatchedPersonId(payload.personId);
          setWatchedPersonName(payload.personName);
          setWatchedMessage(
            payload.results.length === 0
              ? 'No titles matched. Try a movie, a year, or a person\'s name.'
              : null,
          );
        } catch (err) {
          if (cancelled) return;
          setWatchedHits([]);
          setWatchedSourceUrl(null);
          setWatchedPeople([]);
          setWatchedPersonId(null);
          setWatchedPersonName(null);
          setWatchedMessage(err instanceof Error ? err.message : 'Search failed');
        } finally {
          if (!cancelled) setWatchedSearching(false);
        }
      })();
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedListId, watchedPersonPick, watchedQuery, watchlist.country]);

  useEffect(() => {
    if (shareHandled.current || !shareUrl) return;
    const custom = watchlist.lists.filter((list) => list.kind === 'custom');
    if (custom.length === 0) return;
    shareHandled.current = true;
    const targetId =
      shareListId && custom.some((list) => list.id === shareListId) ? shareListId : custom[0]?.id ?? null;
    if (targetId) setSelectedListId(targetId);
    setCatalogQuery(shareUrl);
    router.replace('/lists/watchlist' as Href);
  }, [router, shareListId, shareUrl, watchlist.lists]);

  // Deep link (e.g. from a streaming alert): /lists/watchlist?titleId=… opens that title.
  // setParams keeps this screen mounted; replace() remounts and drops openItemId.
  useEffect(() => {
    if (!deepTitleId) return;
    setPendingTitleId(deepTitleId);
    router.setParams({ titleId: undefined });
  }, [deepTitleId, router]);

  useEffect(() => {
    if (!pendingTitleId) return;
    if (watchlist.loading || !watchlist.fetched) return;

    const matches = entries.filter((row) => row.title.id === pendingTitleId);
    const entry =
      matches.find((row) => !isWatchedList(row.list) && row.item.status === 'want') ??
      matches.find((row) => !isWatchedList(row.list)) ??
      matches[0] ??
      null;
    if (entry) {
      setSelectedListId(entry.list.id);
      setStatus(null);
      setMediaType(null);
      setProviderId(null);
      setOpenItemId(entry.item.id);
      void watchlist.refreshTitle(entry.title).catch(() => undefined);
    }
    setPendingTitleId(null);
  }, [pendingTitleId, entries, watchlist.fetched, watchlist.loading, watchlist.refreshTitle]);

  useEffect(() => {
    if (!deepGlobalListId) return;
    setGlobalListId(deepGlobalListId);
  }, [deepGlobalListId]);

  const selectedList = watchlist.lists.find((list) => list.id === selectedListId) ?? null;
  const openEntry: WatchlistEntry | null = entries.find((entry) => entry.item.id === openItemId) ?? null;

  function canSettings(listId: string) {
    const list = watchlist.lists.find((item) => item.id === listId);
    if (!list || isWatchedList(list)) return false;
    return canManageWatchlist(list, { userId: watchlist.userId, role, personId });
  }

  function resetListFilters() {
    setCatalogQuery('');
    setCatalogHits([]);
    setCatalogMessage(null);
    setCatalogSourceUrl(null);
    setCatalogPeople([]);
    setCatalogPersonId(null);
    setCatalogPersonName(null);
    setCatalogPersonPick(null);
    setStatus(null);
    setMediaType(null);
    setProviderId(null);
  }

  function updateCatalogQuery(value: string) {
    setCatalogQuery(value);
    setCatalogPersonPick(null);
  }

  function updateWatchedQuery(value: string) {
    setWatchedQuery(value);
    setWatchedPersonPick(null);
  }

  async function openList(id: string) {
    let next = id;
    let facet: 'all' | 'family' | 'hidden' | null = null;
    let nextHomeTab: WatchlistHomeTab | null = null;
    const openingWatched =
      id === 'family' ||
      id === 'private' ||
      id === 'watched' ||
      id === 'hidden' ||
      id === privateList?.id ||
      id === familyList?.id;
    if (openingWatched) {
      setActionError(null);
      setBusy(true);
      try {
        const ensured = await watchlist.ensureWatchedLists();
        if (id === 'family' || id === familyList?.id) {
          next = ensured.familyId;
          facet = 'family';
        } else if (id === 'hidden') {
          next = ensured.privateId;
          facet = 'hidden';
        } else {
          next = ensured.privateId;
          facet = 'all';
        }
        nextHomeTab = 'watched';
      } catch (err) {
        setActionError(watchlistActionError(err));
        setBusy(false);
        return;
      }
      setBusy(false);
    } else {
      nextHomeTab = 'lists';
    }
    setCuratedId(null);
    if (nextHomeTab) setHomeTab(nextHomeTab);
    setWatchedFacet(facet);
    setSelectedListId(next);
    resetListFilters();
    // Carry the Watched hub Movies/Series splitter into the facet detail.
    if (openingWatched) setMediaType(watchedMediaType);
  }

  function goBack() {
    setSelectedListId(null);
    setWatchedFacet(null);
    resetListFilters();
  }

  function openCurated(id: string) {
    setSelectedListId(null);
    resetListFilters();
    setCuratedId(id);
  }

  function hitFromEntry(entry: WatchlistEntry): WatchlistSearchHit {
    return {
      tmdbId: entry.title.tmdbId,
      mediaType: entry.title.mediaType,
      title: entry.title.title,
      year: entry.title.year,
      overview: entry.title.overview,
      posterPath: entry.title.posterPath,
      backdropPath: entry.title.backdropPath,
      imdbId: entry.title.imdbId,
    };
  }

  function openWatched(draft: {
    hit: WatchlistSearchHit;
    sourceUrl?: string | null;
    sourceItemId?: string | null;
    queueListId?: string | null;
    preferContext?: WatchedContext | null;
    preferVisibility?: WatchedVisibility | null;
  }) {
    setActionError(null);
    setWatchedDraft({
      hit: draft.hit,
      sourceUrl: draft.sourceUrl ?? null,
      sourceItemId: draft.sourceItemId ?? null,
      queueListId: draft.queueListId ?? null,
      preferContext: draft.preferContext ?? null,
      preferVisibility: draft.preferVisibility ?? null,
    });
  }

  function openCatalogHit(hit: WatchlistSearchHit) {
    if (!selectedListId) {
      const existing = entries.find(
        (entry) =>
          !isWatchedList(entry.list) &&
          entry.title.mediaType === hit.mediaType &&
          entry.title.tmdbId === hit.tmdbId,
      );
      if (existing) {
        setOpenItemId(existing.item.id);
        return;
      }
      setCuratedHit(hit);
      return;
    }
    const existing = entries.find(
      (entry) =>
        entry.list.id === selectedListId &&
        entry.title.mediaType === hit.mediaType &&
        entry.title.tmdbId === hit.tmdbId,
    );
    if (existing) {
      setOpenItemId(existing.item.id);
      return;
    }
    if (selectedList && isWatchedList(selectedList)) {
      openWatched({
        hit,
        sourceUrl: catalogSourceUrl,
        preferContext:
          watchedFacet === 'family' || selectedList.kind === 'watched_family' ? 'family' : 'alone',
        preferVisibility: watchedFacet === 'hidden' ? 'only_me' : 'family',
      });
      return;
    }
    setCuratedHit(hit);
  }

  async function pickHit(hit: WatchlistSearchHit) {
    if (!selectedListId) {
      openCatalogHit(hit);
      return;
    }
    const key = `${hit.mediaType}-${hit.tmdbId}`;
    if (selectedList && isWatchedList(selectedList)) {
      if (onListKeys.has(key)) {
        openCatalogHit(hit);
        return;
      }
      openWatched({
        hit,
        sourceUrl: catalogSourceUrl,
        preferContext:
          watchedFacet === 'family' || selectedList.kind === 'watched_family' ? 'family' : 'alone',
        preferVisibility: watchedFacet === 'hidden' ? 'only_me' : 'family',
      });
      setCatalogQuery('');
      return;
    }
    if (onListKeys.has(key)) {
      const existing = entries.find(
        (entry) =>
          entry.list.id === selectedListId &&
          entry.title.mediaType === hit.mediaType &&
          entry.title.tmdbId === hit.tmdbId,
      );
      if (!existing) return;
      setAddingKey(key);
      await run(() => watchlist.removeItem(existing.item.id));
      setAddingKey(null);
      return;
    }
    setAddingKey(key);
    await run(() =>
      watchlist.addTitleToList(selectedListId, hit, { status: 'want', sourceUrl: catalogSourceUrl }),
    );
    setAddingKey(null);
  }

  function openSettings(id: string) {
    const list = watchlist.lists.find((item) => item.id === id);
    setRenameId(id);
    setRenameValue(list?.name ?? '');
    setRenameShare({ visibility: list?.visibility ?? 'household', personIds: list?.personIds ?? [] });
    setRenamePublish({
      blurb: list?.blurb ?? '',
      samplePosterPaths: list?.samplePosterPaths ?? [],
    });
  }

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setActionError(null);
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (err) {
      setActionError(watchlistActionError(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const seedsFor = useCallback(
    (id: string) =>
      watchlistRecommendSeeds({
        personId: id,
        reviews: watchlist.reviews,
        entries: entries.map((entry) => ({ title: entry.title, status: entry.item.status })),
      }),
    [entries, watchlist.reviews],
  );
  const savedTitles = useMemo(() => {
    const byKey = new Map<string, { tmdbId: number; mediaType: (typeof entries)[number]['title']['mediaType'] }>();
    for (const entry of entries) {
      byKey.set(`${entry.title.mediaType}-${entry.title.tmdbId}`, {
        tmdbId: entry.title.tmdbId,
        mediaType: entry.title.mediaType,
      });
    }
    return [...byKey.values()];
  }, [entries]);
  const ideaSources = useMemo(() => {
    const rank: Record<WatchlistItemStatus, number> = { watched: 0, watching: 1, want: 2 };
    const byKey = new Map<string, WatchlistIdeaSource>();
    for (const entry of entries) {
      const key = `${entry.title.mediaType}-${entry.title.tmdbId}`;
      const next: WatchlistIdeaSource = {
        tmdbId: entry.title.tmdbId,
        mediaType: entry.title.mediaType,
        title: entry.title.title,
        year: entry.title.year,
        overview: entry.title.overview,
        posterPath: entry.title.posterPath,
        backdropPath: entry.title.backdropPath,
        imdbId: entry.title.imdbId,
        status: entry.item.status,
      };
      const current = byKey.get(key);
      if (!current || rank[next.status] < rank[current.status]) byKey.set(key, next);
    }
    return [...byKey.values()].sort(
      (a, b) => rank[a.status] - rank[b.status] || a.title.localeCompare(b.title),
    );
  }, [entries]);
  async function ensureSelfPerson(): Promise<string> {
    if (selfId) return selfId;
    if (!supabase || !activeHousehold || !user || user.isDevBypass) {
      throw new Error('Sign in to review as yourself');
    }
    const taken = people.some((person) => person.userId === user.id);
    const row = {
      household_id: activeHousehold.id,
      name: selfName,
      person_type: 'adult' as const,
      user_id: taken ? null : user.id,
    };
    let inserted = await supabase.from('household_people').insert(row).select('id').single();
    if (inserted.error && /link a login/i.test(inserted.error.message)) {
      inserted = await supabase.from('household_people').insert({ ...row, user_id: null }).select('id').single();
    }
    if (inserted.error || !inserted.data?.id) {
      throw new Error(inserted.error?.message ?? 'Could not add you to the household');
    }
    await refresh();
    return inserted.data.id;
  }

  const reviewsFor = useCallback(
    (titleId: string): WatchlistCardReview[] =>
      watchlist.reviews
        .filter((review) => review.titleId === titleId)
        .map((review) => ({
          id: review.id,
          name: people.find((person) => person.id === review.personId)?.name ?? 'Someone',
          score: review.score,
        })),
    [people, watchlist.reviews],
  );

  const layout: WatchlistLayoutProps = {
    desktop: mode === 'desktop',
    catalogQuery,
    setCatalogQuery: updateCatalogQuery,
    catalogHits,
    catalogSearching,
    catalogMessage,
    catalogPeople,
    catalogPersonId,
    catalogPersonName,
    onCatalogPersonId: setCatalogPersonPick,
    addingKey,
    onListKeys,
    onPickHit: (hit: WatchlistSearchHit) => {
      void pickHit(hit);
    },
    onOpenHit: openCatalogHit,
    homeTab,
    setHomeTab,
    homeListMatches,
    listCards,
    watchedCards,
    watchedQuery,
    setWatchedQuery: updateWatchedQuery,
    watchedMediaType,
    setWatchedMediaType,
    watchedHits,
    watchedSearching,
    watchedMessage,
    watchedPeople,
    watchedPersonId,
    watchedPersonName,
    onWatchedPersonId: setWatchedPersonPick,
    onPickWatched: (hit: WatchlistSearchHit) => {
      const sourceUrl = watchedSourceUrl;
      updateWatchedQuery('');
      openWatched({
        hit,
        sourceUrl,
        preferContext: 'alone',
        preferVisibility: 'public',
      });
    },
    scoreFor: (titleId: string) => {
      if (!selectedList || !isWatchedList(selectedList)) return null;
      const rows = watchlist.reviews.filter((review) => review.titleId === titleId);
      if (selectedList.kind === 'watched_family' || watchedFacet === 'family') {
        const average = familyReviewAverage(rows.map((review) => review.score));
        return average == null ? null : `Family ${average}`;
      }
      const mine = selfId ? rows.find((review) => review.personId === selfId) : null;
      return mine ? `You ${mine.score}` : null;
    },
    searchPlaceholder:
      selectedList && isWatchedList(selectedList) ? 'Search or add a watched title' : 'Search or add',
    showStatus: !selectedList || !isWatchedList(selectedList),
    catalogAddLabel: 'Add',
    catalogOnListLabel: selectedList && isWatchedList(selectedList) ? 'Open' : 'Remove',
    selectedListId,
    selectedListName: selectedList
      ? isWatchedList(selectedList)
        ? watchedFacet === 'hidden'
          ? 'Watched · Hidden'
          : watchedFacet === 'family'
            ? 'Watched · Family'
            : 'Watched'
        : selectedList.name
      : 'Watchlist',
    onBack: goBack,
    onOpenList: openList,
    onSettings: openSettings,
    canManageList: canSettings,
    entries: visible,
    status,
    setStatus,
    mediaType,
    setMediaType: (type: WatchlistMediaType | null) => {
      setMediaType(type);
      if (watchedFacet != null) setWatchedMediaType(type);
    },
    providerId,
    setProviderId,
    providerOptions,
    emptyLists: 'Create a household or personal list, then search for a movie or paste an IMDb link.',
    emptyItems:
      selectedList && isWatchedList(selectedList)
        ? (() => {
            const media =
              mediaType === 'movie' ? 'movies' : mediaType === 'tv' ? 'series' : null;
            if (watchedFacet === 'hidden') {
              return media
                ? `No hidden ${media} yet.`
                : 'Titles only you can see show up here.';
            }
            if (watchedFacet === 'family') {
              return media
                ? `No family ${media} logged yet.`
                : 'Log something you watched with family.';
            }
            return media
              ? `No ${media} watched yet. Search above to log one.`
              : 'Search above to add something you watched. A review is optional.';
          })()
        : 'Search above for a movie, show, or person, then tap a title to add it.',
    onAddList: () => setAddList(true),
    onImport: () => setImportOpen(true),
    onExport: selectedListId ? () => setExportOpen(true) : undefined,
    exportLabel: 'Share',
    onLookup: () => setLookupOpen(true),
    onWhatNext: () => setIdeasMode('next'),
    onSurprise: () => setIdeasMode('surprise'),
    onLikeThis: () => setIdeasMode('like'),
    onServices: () => router.push('/settings/streaming' as Href),
    servicesSet: streaming.providerIds.length > 0,
    curatedQuery,
    setCuratedQuery,
    curatedMediaType,
    setCuratedMediaType,
    curatedMatches: searchCuratedWatchlists(
      curatedQuery,
      curatedWatchlistsForAudience(watchlist.allowedAudience),
    ),
    curatedPinned: searchCuratedWatchlists(curatedQuery, weeklyLists),
    curatedList: (() => {
      const weekly = curatedId ? weeklyLists.find((list) => list.id === curatedId) : undefined;
      if (weekly) return weekly;
      const list = curatedId ? curatedWatchlistById(curatedId) : null;
      if (!list) return null;
      return canViewAudience(watchlist.allowedAudience, list.audience) ? list : null;
    })(),
    onOpenCurated: openCurated,
    onCloseCurated: () => setCuratedId(null),
    curatedSavedKeys,
    onOpenCuratedTitle: setCuratedHit,
    allowedAudience: watchlist.allowedAudience,
    viewerId: watchlist.userId,
    onOpenGlobalList: setGlobalListId,
    reviewsFor,
    onOpen: (entry: WatchlistEntry) => {
      setOpenItemId(entry.item.id);
      void watchlist.refreshTitle(entry.title).catch(() => undefined);
    },
    country: watchlist.country,
    online: watchlist.online,
    previewOnly,
  };

  const watchedTitle = watchedDraft
    ? (watchlist.titles.find(
        (title) => title.tmdbId === watchedDraft.hit.tmdbId && title.mediaType === watchedDraft.hit.mediaType,
      ) ?? null)
    : null;
  const privateItem = watchedTitle
    ? (watchlist.items.find((item) => item.titleId === watchedTitle.id && item.listId === privateList?.id) ?? null)
    : null;
  const familyItem = watchedTitle
    ? (watchlist.items.find((item) => item.titleId === watchedTitle.id && item.listId === familyList?.id) ?? null)
    : null;
  const savedWatchedItem = privateItem ?? familyItem;
  const savedPlacement = privateItem
    ? watchedPlacementFromItem({
        withFamily: privateItem.withFamily,
        watchedVisibility: privateItem.watchedVisibility,
        published: watchedPublished === true,
      })
    : familyItem
      ? { context: 'family' as const, visibility: 'family' as const, onFamilyList: true }
      : null;
  const myWatchedReview =
    watchedTitle && selfId
      ? (watchlist.reviews.find((review) => review.titleId === watchedTitle.id && review.personId === selfId) ?? null)
      : null;
  const otherWatchedScores = watchedTitle
    ? watchlist.reviews
        .filter((review) => review.titleId === watchedTitle.id && review.personId !== selfId)
        .map((review) => review.score)
    : [];

  function titleIsOnList(listId: string, mediaType: WatchlistMediaType, tmdbId: number) {
    return entries.some(
      (entry) => entry.list.id === listId && entry.title.mediaType === mediaType && entry.title.tmdbId === tmdbId,
    );
  }

  async function addCastTitle(hit: WatchlistSearchHit, listId: string) {
    return run(() => watchlist.addTitleToList(listId, hit, { status: 'want' }));
  }

  if (watchlist.loading && watchlist.lists.length === 0 && watchlist.items.length === 0) {
    return <LoadingState label="Loading watchlist" />;
  }

  return (
    <View style={{ flex: 1 }}>
      <ErrorText message={actionError ?? (watchlist.error ? watchlistActionError(watchlist.error) : null)} />
      <ShareInboxTray
        kind="watchlist"
        onFind={(item) => {
          setSorting(item);
          setAddTitle(true);
        }}
      />
      {mode === 'desktop' ? <WatchlistDesktop {...layout} /> : <WatchlistMobile {...layout} />}
      <WatchlistProviderToggle />
      <AddWatchlistSheet
        visible={addList}
        busy={busy}
        error={actionError}
        onClose={() => setAddList(false)}
        people={people}
        onSave={async (name, share) => {
          const ok = await run(() => watchlist.createList(name, share));
          if (ok) setAddList(false);
        }}
      />
      <CuratedTitleSheet
        visible={Boolean(curatedHit)}
        hit={curatedHit}
        country={watchlist.country}
        lists={customLists}
        savedListIds={curatedHitSavedIds}
        titleOnList={titleIsOnList}
        onAddFromCast={addCastTitle}
        onOpenFromCast={(hit) => {
          lookupReturn.current = false;
          setCuratedHit(hit);
        }}
        busy={busy}
        error={actionError}
        onClose={() => {
          setCuratedHit(null);
          // Back to the lookup results if that's where the title was opened from.
          if (lookupReturn.current) setLookupOpen(true);
          lookupReturn.current = false;
        }}
        onWatched={(hit) => {
          lookupReturn.current = false;
          setCuratedHit(null);
          openWatched({ hit });
        }}
        onAdd={async (hit, listId, nextStatus) => {
          lookupReturn.current = false;
          const ok = await run(() => watchlist.addTitleToList(listId, hit, { status: nextStatus }));
          if (ok) setCuratedHit(null);
        }}
      />
      <LookupSheet
        visible={lookupOpen}
        country={watchlist.country}
        onClose={() => setLookupOpen(false)}
        onPick={(hit) => {
          lookupReturn.current = true;
          setLookupOpen(false);
          setCuratedHit(hit);
        }}
      />
      <AddTitleSheet
        visible={addTitle}
        lists={customLists}
        defaultListId={
          sorting?.listId && customLists.some((list) => list.id === sorting.listId)
            ? sorting.listId
            : selectedList && isWatchedList(selectedList)
              ? null
              : selectedListId
        }
        initialQuery={sorting ? sorting.url || sorting.title : null}
        country={watchlist.country}
        busy={busy}
        error={actionError}
        onClose={() => {
          setAddTitle(false);
          setSorting(null);
        }}
        onWatched={(hit, sourceUrl) => {
          const sorted = sorting;
          setAddTitle(false);
          setSorting(null);
          if (sorted) void shareInbox.remove(sorted.id).catch(() => undefined);
          openWatched({ hit, sourceUrl });
        }}
        onAdd={async (hit, listId, nextStatus, sourceUrl) => {
          const sorted = sorting;
          const ok = await run(() => watchlist.addTitleToList(listId, hit, { status: nextStatus, sourceUrl }));
          if (ok) {
            setAddTitle(false);
            setSorting(null);
            if (sorted) void shareInbox.remove(sorted.id).catch(() => undefined);
          }
        }}
      />
      <WatchlistSettingsSheet
        visible={Boolean(renameId)}
        name={renameValue}
        onNameChange={setRenameValue}
        share={renameShare}
        onShareChange={setRenameShare}
        publish={renamePublish}
        onPublishChange={setRenamePublish}
        posterChoices={watchlist.titles
          .filter(
            (title) =>
              Boolean(title.posterPath) &&
              watchlist.items.some((item) => item.listId === renameId && item.titleId === title.id),
          )
          .map((title) => ({ title: title.title, posterPath: title.posterPath! }))}
        people={people}
        busy={busy}
        error={actionError}
        onClose={() => setRenameId(null)}
        onSave={async () => {
          if (!renameId) return;
          const ok = await run(() =>
            watchlist.updateList(renameId, {
              name: renameValue,
              share: renameShare,
              publish: renameShare.visibility === 'global' ? renamePublish : undefined,
            }),
          );
          if (ok) setRenameId(null);
        }}
        onDelete={
          renameId
            ? async () => {
                const ok = await run(() => watchlist.deleteList(renameId));
                if (ok) {
                  if (selectedListId === renameId) setSelectedListId(null);
                  setRenameId(null);
                }
              }
            : undefined
        }
      />
      <TitleSheet
        visible={Boolean(openEntry)}
        entry={openEntry}
        country={watchlist.country}
        reviews={watchlist.reviews}
        people={people}
        selfName={selfName}
        selfPersonId={selfId}
        defaultPersonId={selfId ?? 'self'}
        userId={watchlist.userId}
        allowedAudience={watchlist.allowedAudience}
        onOpenGlobalList={(listId) => {
          setOpenItemId(null);
          setGlobalListId(listId);
        }}
        onSaveReview={async (reviewPersonId, score, body, opts) => {
          if (!openEntry) return;
          const ok = await run(async () => {
            const writingAsSelf = reviewPersonId === 'self' || reviewPersonId === selfId;
            const id = reviewPersonId === 'self' ? await ensureSelfPerson() : reviewPersonId;
            await watchlist.saveReview(openEntry.title.id, id, score, body);
            if (!writingAsSelf || !watchlist.userId) return;
            const title = openEntry.title;
            if (opts.showOnProfile) {
              await saveGlobalReview({
                userId: watchlist.userId,
                tmdbId: title.tmdbId,
                mediaType: title.mediaType,
                score,
                body,
                title: title.title,
                year: title.year,
                posterPath: title.posterPath,
              });
            } else if (opts.profileKnown && ownPublicReview) {
              await deleteGlobalReviewForTitle({
                userId: watchlist.userId,
                tmdbId: title.tmdbId,
                mediaType: title.mediaType,
              });
              await clearPublicWatchedScore({
                userId: watchlist.userId,
                tmdbId: title.tmdbId,
                mediaType: title.mediaType,
              });
            }
          });
          if (ok) setSocialRefresh((value) => value + 1);
        }}
        onDeleteReview={async (reviewId) => {
          const row = watchlist.reviews.find((review) => review.id === reviewId);
          const ok = await run(async () => {
            await watchlist.deleteReview(reviewId);
            if (!row || !selfId || row.personId !== selfId || !watchlist.userId || !openEntry) return;
            if (row.titleId !== openEntry.title.id || !ownPublicReview) return;
            await deleteGlobalReviewForTitle({
              userId: watchlist.userId,
              tmdbId: openEntry.title.tmdbId,
              mediaType: openEntry.title.mediaType,
            });
            await clearPublicWatchedScore({
              userId: watchlist.userId,
              tmdbId: openEntry.title.tmdbId,
              mediaType: openEntry.title.mediaType,
            });
          });
          if (ok) setSocialRefresh((value) => value + 1);
        }}
        publicReview={ownPublicReview}
        profileKnown={profileKnown}
        socialRefresh={socialRefresh}
        onOwnReview={(review) => {
          setOwnPublicReview(review);
          setProfileKnown(true);
        }}
        busy={busy}
        error={actionError}
        onClose={() => setOpenItemId(null)}
        onStatus={async (next) => {
          if (!openEntry) return;
          await run(() => watchlist.updateItem(openEntry.item.id, { status: next }));
        }}
        onMarkWatched={() => {
          if (!openEntry) return;
          const scope = watchedScope(openEntry.list);
          const history =
            privateList &&
            watchlist.items.find(
              (item) => item.titleId === openEntry.title.id && item.listId === privateList.id,
            );
          const placement = history
            ? watchedPlacementFromItem({
                withFamily: history.withFamily,
                watchedVisibility: history.watchedVisibility,
                published: false,
              })
            : scope === 'family'
              ? { context: 'family' as const, visibility: 'family' as const }
              : scope === 'private'
                ? { context: 'alone' as const, visibility: 'only_me' as const }
                : null;
          openWatched({
            hit: hitFromEntry(openEntry),
            sourceUrl: openEntry.title.sourceUrl,
            sourceItemId: scope ? null : openEntry.item.id,
            preferContext: placement?.context ?? (watchedFacet === 'family' ? 'family' : 'alone'),
            preferVisibility:
              placement?.visibility ?? (watchedFacet === 'hidden' ? 'only_me' : watchedFacet === 'family' ? 'family' : 'family'),
          });
        }}
        onSaveNotes={async (notes) => {
          if (!openEntry) return;
          await run(() => watchlist.updateItem(openEntry.item.id, { notes }));
        }}
        onRemove={async () => {
          if (!openEntry) return;
          const ok = await run(async () => {
            if (isWatchedList(openEntry.list)) {
              await watchlist.removeWatched(openEntry.title.id);
              return;
            }
            await watchlist.removeItem(openEntry.item.id);
          });
          if (ok) setOpenItemId(null);
        }}
        lists={customLists}
        defaultListId={openEntry?.list.kind === 'custom' ? openEntry.list.id : (customLists[0]?.id ?? null)}
        titleOnList={titleIsOnList}
        onAddFromCast={addCastTitle}
        onOpenFromCast={(hit) => {
          const existing = entries.find(
            (entry) =>
              !isWatchedList(entry.list) &&
              entry.title.mediaType === hit.mediaType &&
              entry.title.tmdbId === hit.tmdbId,
          );
          setOpenItemId(existing?.item.id ?? null);
          setCuratedHit(existing ? null : hit);
        }}
        onRefresh={async () => {
          if (!openEntry) return;
          await run(() => watchlist.refreshTitle(openEntry.title, true));
        }}
      />
      <WatchedSheet
        visible={watchedDraft != null}
        hit={watchedDraft?.hit ?? null}
        savedItemId={savedWatchedItem?.id ?? null}
        initialContext={
          watchedDraft?.preferContext ??
          savedPlacement?.context ??
          (watchedFacet === 'family' ? 'family' : 'alone')
        }
        initialVisibility={
          watchedDraft?.preferVisibility ??
          savedPlacement?.visibility ??
          (watchedFacet === 'hidden' ? 'only_me' : watchedFacet === 'family' ? 'family' : 'public')
        }
        myReview={myWatchedReview}
        otherScores={otherWatchedScores}
        busy={busy}
        error={actionError}
        onClose={() => setWatchedDraft(null)}
        onSave={async (placement, review) => {
          if (!watchedDraft) return;
          const draft = watchedDraft;
          const ok = await run(async () => {
            if (review.body.trim() && review.score == null) {
              throw new Error('Add a score to keep the note, or clear the note.');
            }
            const titleId = await watchlist.placeWatched({
              hit: draft.hit,
              sourceUrl: draft.sourceUrl,
              context: placement.context,
              visibility: placement.visibility,
              sourceItemId: draft.sourceItemId,
              queueListId: draft.queueListId,
            });
            const existing = selfId
              ? watchlist.reviews.find((row) => row.titleId === titleId && row.personId === selfId)
              : null;
            if (review.score != null) {
              const person = await ensureSelfPerson();
              await watchlist.saveReview(titleId, person, review.score, review.body);
            } else if (existing) {
              await watchlist.deleteReview(existing.id);
            }
            if (watchlist.userId) {
              const titleFields = {
                userId: watchlist.userId,
                tmdbId: draft.hit.tmdbId,
                mediaType: draft.hit.mediaType,
                title: draft.hit.title,
                year: draft.hit.year,
                posterPath: draft.hit.posterPath,
              };
              if (placement.visibility === 'public' && review.score != null) {
                await saveGlobalReview({
                  ...titleFields,
                  score: review.score,
                  body: review.body,
                });
              } else if (placement.visibility === 'public') {
                await deleteGlobalReviewForTitle(titleFields);
                await upsertPublicWatched({ ...titleFields, score: null });
              } else {
                await deleteGlobalReviewForTitle(titleFields);
                await removePublicWatched(titleFields);
              }
            }
          });
          if (ok) setWatchedDraft(null);
        }}
        onRemove={async () => {
          if (!watchedTitle) return;
          const ok = await run(() => watchlist.removeWatched(watchedTitle.id));
          if (ok) {
            if (savedWatchedItem && openItemId === savedWatchedItem.id) setOpenItemId(null);
            if (familyItem && openItemId === familyItem.id) setOpenItemId(null);
            setWatchedDraft(null);
          }
        }}
      />
      <IdeasSheet
        visible={ideasMode != null}
        mode={ideasMode}
        people={people}
        defaultPersonId={personId}
        seedsFor={seedsFor}
        library={ideaSources}
        country={watchlist.country}
        recommendScope={streaming.recommendScope}
        providerIds={streaming.providerIds}
        saved={savedTitles}
        lists={customLists}
        defaultListId={selectedList && isWatchedList(selectedList) ? (customLists[0]?.id ?? null) : selectedListId}
        busy={busy}
        error={actionError}
        onClose={() => setIdeasMode(null)}
        onOpenServices={() => {
          setIdeasMode(null);
          router.push('/settings/streaming' as Href);
        }}
        onAdd={async (hit, listId) => {
          await run(() => watchlist.addTitleToList(listId, hit, { status: 'want' }));
        }}
      />
      <GlobalListSheet
        visible={Boolean(globalListId)}
        listId={globalListId}
        allowedAudience={watchlist.allowedAudience}
        viewerId={watchlist.userId}
        onClose={() => {
          setGlobalListId(null);
          if (deepGlobalListId) router.replace('/lists/watchlist' as Href);
        }}
        onOpenList={setGlobalListId}
        onAddTitle={(hit) => {
          const activeCustom =
            selectedList && !isWatchedList(selectedList) ? selectedList.id : null;
          const listId = activeCustom ?? customLists[0]?.id ?? null;
          if (!listId) {
            setActionError('Create a watchlist first, then add titles from a shared list.');
            return;
          }
          void run(() => watchlist.addTitleToList(listId, hit, { status: 'want' }));
        }}
      />
      <ListExportSheet
        visible={exportOpen}
        input={
          selectedList
            ? watchlistExportInput(
                selectedList.name,
                selectedList.id,
                entries.filter((entry) => entry.list.id === selectedList.id),
                {
                  ratingsByTitleId: new Map(
                    (watchlist.reviews ?? [])
                      .filter((review) => selfId && review.personId === selfId)
                      .map((review) => [review.titleId, review.score] as const),
                  ),
                },
              )
            : null
        }
        linkShare={
          selectedList && !isWatchedList(selectedList) && canSettings(selectedList.id)
            ? {
                preview: sharePreview([
                  `${selfName}'s ${selectedList.name}`,
                  `${entries.filter((entry) => entry.list.id === selectedList.id).length} titles`,
                ]),
                state: {
                  isShared: selectedList.isShared,
                  shareToken: selectedList.shareToken,
                  url:
                    selectedList.isShared && selectedList.shareToken
                      ? buildShareUrl('watchlist', selectedList.shareToken)
                      : null,
                },
                busy: linkShareBusy,
                error: linkShareError,
                onToggle: async (enabled) => {
                  setLinkShareBusy(true);
                  setLinkShareError(null);
                  try {
                    return enabled
                      ? await watchlist.enableLinkShare(selectedList.id)
                      : await watchlist.disableLinkShare(selectedList.id);
                  } catch (err) {
                    setLinkShareError(err instanceof Error ? err.message : 'Could not update share link');
                    throw err;
                  } finally {
                    setLinkShareBusy(false);
                  }
                },
                onReset: async () => {
                  setLinkShareBusy(true);
                  setLinkShareError(null);
                  try {
                    return await watchlist.resetLinkShare(selectedList.id);
                  } catch (err) {
                    setLinkShareError(err instanceof Error ? err.message : 'Could not reset share link');
                    throw err;
                  } finally {
                    setLinkShareBusy(false);
                  }
                },
              }
            : null
        }
        onClose={() => {
          setExportOpen(false);
          setLinkShareError(null);
        }}
      />
      <ListImportWizard
        visible={importOpen}
        kind="watchlist"
        country={watchlist.country}
        existingLists={customLists.map((list) => ({ id: list.id, name: list.name }))}
        existingItems={watchlistDedupe(entries)}
        writers={
          {
            ensureTargetList: async (target) => {
              if (target.mode === 'existing') return target.listId;
              return watchlist.createList(target.name, { visibility: 'private', personIds: [] });
            },
            writeRow: async (listId, row) => {
              if (!listId || row.tmdbId == null) return;
              const mediaType = row.mediaType ?? 'movie';
              await watchlist.addTitleToList(listId, asWatchlistHit({ ...row, tmdbId: row.tmdbId, mediaType }), {
                sourceUrl: row.url,
                status: row.itemStatus ?? 'want',
              });
              if (row.rating != null && selfId && supabase && activeHousehold) {
                const { data } = await supabase
                  .from('watchlist_titles')
                  .select('id')
                  .eq('household_id', activeHousehold.id)
                  .eq('tmdb_id', row.tmdbId)
                  .eq('media_type', mediaType)
                  .maybeSingle();
                if (data?.id) await watchlist.saveReview(data.id, selfId, row.rating, '');
              }
            },
          } satisfies ListImportWriters
        }
        onClose={() => setImportOpen(false)}
      />
    </View>
  );
}
