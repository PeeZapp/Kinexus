import type { WatchlistAudience } from './ratings';

export type StashPriceSource = 'manual' | 'scraped';

export type StashDetailStatus = 'ready' | 'pending';

export type StashListVisibility = 'household' | 'private' | 'people';

export type StashProduct = {
  id: string;
  householdId: string;
  title: string;
  currentPrice: number | null;
  originalPrice: number | null;
  isOnSale: boolean;
  imageUrl: string | null;
  sourceUrl: string;
  storeName: string | null;
  description: string | null;
  sku: string | null;
  priceSource: StashPriceSource | null;
  detailStatus: StashDetailStatus;
  detailAttempts: number;
  isOwned: boolean;
  notes: string | null;
  /** Cheaper-find candidate; Switch promotes it to the live link/price. */
  candidateSourceUrl: string | null;
  candidatePrice: number | null;
  candidateStoreName: string | null;
  candidateCurrency: string | null;
  /** Prior live offer retained after Switch. */
  previousSourceUrl: string | null;
  previousPrice: number | null;
  previousStoreName: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StashListKind = 'checklist' | 'wishlist';

export type StashList = {
  id: string;
  householdId: string;
  createdBy: string | null;
  name: string;
  kind: StashListKind;
  visibility: StashListVisibility;
  personIds: string[];
  parentListId: string | null;
  shareToken: string | null;
  isShared: boolean;
  emoji: string | null;
  theme: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StashListProduct = {
  listId: string;
  productId: string;
  addedAt: string;
};

export type StashListNode = StashList & { children: StashListNode[] };

export type StashListItemPriority = 0 | 1 | 2 | 3 | 4;

export type StashListRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export type StashListItem = {
  id: string;
  householdId: string;
  listId: string;
  title: string;
  notes: string | null;
  category: string | null;
  priority: StashListItemPriority;
  dueOn: string | null;
  recurrence: StashListRecurrence;
  assignedPersonId: string | null;
  isChecked: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type SavedLinkType = 'recipe' | 'video' | 'article' | 'tool' | 'place' | 'product' | 'other';

export type SavedLinkStatus = 'saved' | 'try_next' | 'tried' | 'liked' | 'not_for_me' | 'archived';

export type SavedLinkPriority = 0 | 1 | 2 | 3 | 4;

export type SavedLinkCollection = {
  id: string;
  householdId: string;
  createdBy: string | null;
  name: string;
  description: string | null;
  color: string | null;
  visibility: StashListVisibility;
  personIds: string[];
  position: number;
  createdAt: string;
  updatedAt: string;
};

export type SavedLink = {
  id: string;
  householdId: string;
  createdBy: string | null;
  collectionIds: string[];
  url: string;
  canonicalUrl: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  linkType: SavedLinkType;
  status: SavedLinkStatus;
  priority: SavedLinkPriority;
  tags: string[];
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ScrapedProduct = {
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  storeName: string | null;
  currentPrice: number | null;
  originalPrice: number | null;
  sku: string | null;
};

export type ScrapedLink = {
  url: string;
  canonicalUrl: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
  faviconUrl: string | null;
  linkType: SavedLinkType;
};

export type WatchlistVisibility = 'household' | 'private' | 'people' | 'global';

export type WatchlistListKind = 'custom' | 'watched_family' | 'watched_private';

/** @deprecated Prefer WatchedContext + WatchedVisibility. Kept for MCP/list kind compat. */
export type WatchedScope = 'private' | 'family';

/** Who you watched with. */
export type WatchedContext = 'alone' | 'family';

/** Who can see this watched title. */
export type WatchedVisibility = 'only_me' | 'family' | 'public';

export type WatchlistMediaType = 'movie' | 'tv';

export type WatchlistItemStatus = 'want' | 'watching' | 'watched';

export type WatchlistOfferType = 'flatrate' | 'ads' | 'free' | 'rent' | 'buy';

export type WatchlistList = {
  id: string;
  householdId: string;
  createdBy: string | null;
  name: string;
  visibility: WatchlistVisibility;
  kind: WatchlistListKind;
  /** Ceiling band for titles on a globally shared list. */
  audience: WatchlistAudience;
  /** Short public description when shared with everyone. */
  blurb: string | null;
  /** Up to four poster paths shown on the shared shelf. */
  samplePosterPaths: string[];
  /** Public link-share token (independent of household visibility). */
  shareToken: string | null;
  isShared: boolean;
  personIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type WatchlistProvider = {
  offerType: WatchlistOfferType;
  providerId: number;
  providerName: string;
  logoPath: string | null;
  displayPriority: number;
};

export type WatchlistTitle = {
  id: string;
  householdId: string;
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  imdbId: string | null;
  sourceUrl: string | null;
  tmdbWatchUrl: string | null;
  trailerUrl: string | null;
  contentRating: string | null;
  audience: WatchlistAudience | null;
  providers: WatchlistProvider[];
  providersCountry: string | null;
  providersFetchedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WatchlistGlobalReview = {
  id: string;
  userId: string;
  alias: string;
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string | null;
  year: number | null;
  posterPath: string | null;
  score: number;
  body: string | null;
  upvotes: number;
  downvotes: number;
  myVote: -1 | 0 | 1;
  createdAt: string;
  updatedAt: string;
};

export type WatchlistPublicWatched = {
  id: string;
  userId: string;
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  score: number | null;
  updatedAt: string;
};

export type WatchlistItem = {
  id: string;
  householdId: string;
  listId: string;
  titleId: string;
  addedBy: string | null;
  status: WatchlistItemStatus;
  notes: string | null;
  addedAt: string;
  /** Meaningful on watched_private history rows. */
  withFamily: boolean;
  /** Meaningful on watched_private history rows. */
  watchedVisibility: WatchedVisibility | null;
};

export type WatchlistEntry = {
  item: WatchlistItem;
  list: WatchlistList;
  title: WatchlistTitle;
};

export type WatchlistSearchHit = {
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  imdbId: string | null;
  director?: string;
};

export type WatchlistReview = {
  id: string;
  householdId: string;
  titleId: string;
  personId: string;
  score: number;
  body: string | null;
  updatedAt: string;
};

export type WatchlistRecommendSeed = {
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  userScore: number | null;
};

export type WatchlistSuggestion = WatchlistSearchHit & {
  publicScore: number | null;
  reason: string | null;
};

export type WatchlistResolvedTitle = WatchlistSearchHit & {
  sourceUrl: string | null;
  tmdbWatchUrl: string | null;
  trailerUrl: string | null;
  contentRating: string | null;
  audience: WatchlistAudience | null;
  providers: WatchlistProvider[];
  providersCountry: string;
};

export type WatchlistUrlParse =
  | { kind: 'imdb'; imdbId: string }
  | { kind: 'tmdb'; mediaType: WatchlistMediaType; tmdbId: number }
  | { kind: 'search'; query: string; source: string }
  | { kind: 'list'; source: string }
  | { kind: 'invalid'; reason: string };
