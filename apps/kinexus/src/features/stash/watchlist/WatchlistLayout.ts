import type {
  CuratedWatchlist,
  CuratedWatchlistMatch,
  WatchlistAudience,
  WatchlistEntry,
  WatchlistItemStatus,
  WatchlistMediaType,
  WatchlistProviderOption,
  WatchlistSearchHit,
} from '@kinexus/domain';

import type { WatchlistPersonHit, WatchlistSearchHitWithRole } from '@/src/features/stash/watchlist-api';
import type { WatchlistHomeTab } from '@/src/features/stash/watchlist/WatchlistHome';
import type { WatchlistCardReview, WatchlistListCardModel } from '@/src/features/stash/watchlist/WatchlistShared';

export type WatchlistLayoutProps = {
  homeTab: WatchlistHomeTab;
  setHomeTab: (tab: WatchlistHomeTab) => void;
  desktop: boolean;
  catalogQuery: string;
  setCatalogQuery: (v: string) => void;
  catalogHits: readonly WatchlistSearchHitWithRole[];
  catalogSearching: boolean;
  catalogMessage: string | null;
  catalogPeople: readonly WatchlistPersonHit[];
  catalogPersonId: number | null;
  catalogPersonName: string | null;
  onCatalogPersonId: (id: number) => void;
  addingKey: string | null;
  onListKeys: ReadonlySet<string>;
  onPickHit: (hit: WatchlistSearchHit) => void;
  onOpenHit: (hit: WatchlistSearchHit) => void;
  homeListMatches: WatchlistEntry[];
  listCards: WatchlistListCardModel[];
  watchedCards: WatchlistListCardModel[];
  watchedQuery: string;
  setWatchedQuery: (value: string) => void;
  watchedMediaType: WatchlistMediaType | null;
  setWatchedMediaType: (type: WatchlistMediaType | null) => void;
  watchedHits: readonly WatchlistSearchHitWithRole[];
  watchedSearching: boolean;
  watchedMessage: string | null;
  watchedPeople: readonly WatchlistPersonHit[];
  watchedPersonId: number | null;
  watchedPersonName: string | null;
  onWatchedPersonId: (id: number) => void;
  onPickWatched: (hit: WatchlistSearchHit) => void;
  scoreFor: (titleId: string) => string | null;
  searchPlaceholder: string;
  showStatus: boolean;
  catalogAddLabel: string;
  catalogOnListLabel: string;
  selectedListId: string | null;
  selectedListName: string;
  onBack: () => void;
  onOpenList: (id: string) => void;
  onSettings?: (id: string) => void;
  canManageList: (id: string) => boolean;
  entries: WatchlistEntry[];
  status: WatchlistItemStatus | null;
  setStatus: (status: WatchlistItemStatus | null) => void;
  mediaType: WatchlistMediaType | null;
  setMediaType: (type: WatchlistMediaType | null) => void;
  providerId: number | null;
  setProviderId: (id: number | null) => void;
  providerOptions: WatchlistProviderOption[];
  emptyLists: string;
  emptyItems: string;
  onAddList: () => void;
  onImport?: () => void;
  onExport?: () => void;
  exportLabel?: string;
  onLookup: () => void;
  onWhatNext: () => void;
  onSurprise: () => void;
  onLikeThis: () => void;
  onServices: () => void;
  servicesSet: boolean;
  curatedQuery: string;
  setCuratedQuery: (value: string) => void;
  curatedMediaType: WatchlistMediaType;
  setCuratedMediaType: (value: WatchlistMediaType) => void;
  curatedMatches: readonly CuratedWatchlistMatch[];
  /** Weekly-updated lists pinned at the top of the Curated tab. */
  curatedPinned: readonly CuratedWatchlistMatch[];
  curatedList: CuratedWatchlist | null;
  onOpenCurated: (id: string) => void;
  onCloseCurated: () => void;
  onOpenCuratedTitle: (hit: WatchlistSearchHit) => void;
  curatedSavedKeys: ReadonlySet<string>;
  allowedAudience: WatchlistAudience;
  viewerId: string | null;
  onOpenGlobalList: (id: string) => void;
  reviewsFor: (titleId: string) => readonly WatchlistCardReview[];
  onOpen: (entry: WatchlistEntry) => void;
  country: string;
  online: boolean;
  /** DEV Trakt preview: disable add/import writes. */
  previewOnly?: boolean;
};
