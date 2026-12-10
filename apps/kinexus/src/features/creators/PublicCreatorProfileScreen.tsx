import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';

import {
  mediaTypeLabel,
  tmdbImageUrl,
  viewerAudience,
  type ProfileItem,
  type ProfileItemKind,
  type PublicProfile,
  type WatchlistPublicWatched,
} from '@kinexus/domain';

import {
  blockCreatorProfile,
  fetchPublicCreatorProfile,
  reportCreatorProfile,
} from '@/src/features/creators/creators-api';
import { OwnPublicProfileEditSheet } from '@/src/features/creators/public-profile-edit';
import { BackLink, Btn, Field } from '@/src/features/household/ui';
import { recipeHref } from '@/src/features/meals/recipe-href';
import { Sheet } from '@/src/features/meals/meals-kit';
import { FilterBar, FilterDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { ProfileAvatar } from '@/src/features/shell/ProfileAvatar';
import { EmptyState, ErrorBanner, LoadingState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { SETTINGS_HREF } from '@/src/features/shell/modules';
import {
  fetchWatchlistSocialProfile,
  type WatchlistSocialReview,
} from '@/src/features/stash/watchlist-social';
import { SearchField } from '@/src/features/train/ui';
import { useAuth } from '@/src/lib/auth';
import { confirmAction } from '@/src/lib/confirm';
import { useHousehold } from '@/src/lib/household';
import { useBackLink } from '@/src/lib/navigation';

/** Train (workout/plan) profile publishing is paused until share model is redesigned. */
const KIND_TABS: { kind: ProfileItemKind; label: string }[] = [
  { kind: 'recipe', label: 'Recipes' },
  { kind: 'watchlist', label: 'Watchlists' },
];

type ProfileTab = ProfileItemKind | 'watched' | 'reviews';
type MediaFilter = 'all' | 'movie' | 'tv';
type ProfileSort =
  | 'newest'
  | 'oldest'
  | 'title_asc'
  | 'title_desc'
  | 'score_desc'
  | 'score_asc'
  | 'year_desc';

const PAGE_SIZE = 20;

const MEDIA_OPTIONS: { value: MediaFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV' },
];

const CATALOG_SORTS: { value: ProfileSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'title_asc', label: 'A–Z' },
  { value: 'title_desc', label: 'Z–A' },
];

const MEDIA_SORTS: { value: ProfileSort; label: string }[] = [
  { value: 'score_desc', label: 'Highest rated' },
  { value: 'score_asc', label: 'Lowest rated' },
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'title_asc', label: 'A–Z' },
  { value: 'year_desc', label: 'Year' },
];

function defaultSortForTab(tab: ProfileTab): ProfileSort {
  return tab === 'reviews' || tab === 'watched' ? 'score_desc' : 'newest';
}

function matchesQuery(haystack: string, query: string): boolean {
  if (!query) return true;
  return haystack.toLowerCase().includes(query);
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base' });
}

function compareTime(a: string | null | undefined, b: string | null | undefined): number {
  const left = a ? Date.parse(a) : 0;
  const right = b ? Date.parse(b) : 0;
  return left - right;
}

function itemHref(item: ProfileItem): Href {
  switch (item.kind) {
    case 'recipe':
      return recipeHref(item.id);
    case 'watchlist':
      return `/lists/watchlist?globalListId=${encodeURIComponent(item.id)}` as Href;
    case 'workout':
    case 'plan':
      return SETTINGS_HREF;
  }
}

export function PublicCreatorProfileScreen() {
  const params = useLocalSearchParams<{ key?: string }>();
  const key = typeof params.key === 'string' ? params.key : Array.isArray(params.key) ? params.key[0] : '';
  const router = useRouter();
  const back = useBackLink(SETTINGS_HREF, 'Settings');
  const { user } = useAuth();
  const { role, people } = useHousehold();
  const selfPerson = people.find((person) => person.userId === user?.id) ?? null;
  const allowedAudience = viewerAudience({ role, birthday: selfPerson?.birthday ?? null });

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kindPresence, setKindPresence] = useState<Partial<Record<ProfileItemKind, boolean>>>({});
  const [activeTab, setActiveTab] = useState<ProfileTab>('recipe');
  const [items, setItems] = useState<ProfileItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [watched, setWatched] = useState<WatchlistPublicWatched[]>([]);
  const [reviews, setReviews] = useState<WatchlistSocialReview[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [sort, setSort] = useState<ProfileSort>('newest');
  const { openMenu, toggleMenu, pick } = useFilterMenus();

  const isOwn = Boolean(user && !user.isDevBypass && profile && user.id === profile.permanentId);
  const isMediaTab = activeTab === 'watched' || activeTab === 'reviews';
  const sortOptions = isMediaTab ? MEDIA_SORTS : CATALOG_SORTS;
  const visibleTabs = useMemo(() => {
    const tabs: { id: ProfileTab; label: string }[] = KIND_TABS.filter((tab) => kindPresence[tab.kind]).map(
      (tab) => ({ id: tab.kind, label: tab.label }),
    );
    if (watched.length > 0) tabs.push({ id: 'watched', label: 'Watched' });
    if (reviews.length > 0) tabs.push({ id: 'reviews', label: 'Reviews' });
    return tabs;
  }, [kindPresence, reviews.length, watched.length]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredWatched = useMemo(() => {
    const rows = watched.filter((item) => {
      if (mediaFilter !== 'all' && item.mediaType !== mediaFilter) return false;
      return matchesQuery(`${item.title} ${item.year ?? ''}`, normalizedQuery);
    });
    rows.sort((a, b) => {
      if (sort === 'score_desc') return (b.score ?? -1) - (a.score ?? -1) || compareText(a.title, b.title);
      if (sort === 'score_asc') return (a.score ?? 999) - (b.score ?? 999) || compareText(a.title, b.title);
      if (sort === 'title_asc') return compareText(a.title, b.title);
      if (sort === 'year_desc') return (b.year ?? 0) - (a.year ?? 0) || compareText(a.title, b.title);
      if (sort === 'oldest') return compareTime(a.updatedAt, b.updatedAt);
      return compareTime(b.updatedAt, a.updatedAt);
    });
    return rows;
  }, [mediaFilter, normalizedQuery, sort, watched]);

  const filteredReviews = useMemo(() => {
    const rows = reviews.filter((item) => {
      if (mediaFilter !== 'all' && item.mediaType !== mediaFilter) return false;
      const title = item.title?.trim() || '';
      return matchesQuery(`${title} ${item.body ?? ''} ${item.year ?? ''}`, normalizedQuery);
    });
    rows.sort((a, b) => {
      const titleA = a.title?.trim() || '';
      const titleB = b.title?.trim() || '';
      if (sort === 'score_desc') return b.score - a.score || compareText(titleA, titleB);
      if (sort === 'score_asc') return a.score - b.score || compareText(titleA, titleB);
      if (sort === 'title_asc') return compareText(titleA, titleB);
      if (sort === 'year_desc') return (b.year ?? 0) - (a.year ?? 0) || compareText(titleA, titleB);
      if (sort === 'oldest') return compareTime(a.createdAt, b.createdAt);
      return compareTime(b.createdAt, a.createdAt);
    });
    return rows;
  }, [mediaFilter, normalizedQuery, reviews, sort]);

  const filteredItems = useMemo(() => {
    const rows = items.filter((item) => matchesQuery(item.title, normalizedQuery));
    rows.sort((a, b) => {
      if (sort === 'title_asc') return compareText(a.title, b.title);
      if (sort === 'title_desc') return compareText(b.title, a.title);
      if (sort === 'oldest') return compareTime(a.publishedAt, b.publishedAt);
      return compareTime(b.publishedAt, a.publishedAt);
    });
    return rows;
  }, [items, normalizedQuery, sort]);

  const load = useCallback(async () => {
    const trimmed = key.trim();
    if (!trimmed) {
      setUnavailable(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    setUnavailable(false);
    setActionError(null);
    try {
      const probes = await Promise.all(
        KIND_TABS.map(async (tab) => {
          try {
            const res = await fetchPublicCreatorProfile(trimmed, { kind: tab.kind, limit: 1 });
            return { tab: tab.kind, profile: res.profile, hasItems: res.items.length > 0 };
          } catch (err) {
            const message = err instanceof Error ? err.message : '';
            if (/not found|404|hidden|blocked|isn't available/i.test(message)) {
              return { tab: tab.kind, profile: null, hasItems: false, unavailable: true as const };
            }
            throw err;
          }
        }),
      );
      const firstUnavailable = probes.find((row) => 'unavailable' in row && row.unavailable);
      const found = probes.find((row) => row.profile);
      if (!found?.profile || firstUnavailable) {
        setProfile(null);
        setUnavailable(true);
        setItems([]);
        setKindPresence({});
        setWatched([]);
        setReviews([]);
        return;
      }
      const presence: Partial<Record<ProfileItemKind, boolean>> = {};
      for (const row of probes) {
        if (row.profile) presence[row.tab] = row.hasItems;
      }
      const social = await fetchWatchlistSocialProfile({
        userId: found.profile.permanentId,
        viewerId: user?.id ?? null,
        allowedAudience,
      }).catch(() => null);
      const nextWatched = social?.watched ?? [];
      const nextReviews = social?.reviews ?? [];
      setWatched(nextWatched);
      setReviews(nextReviews);

      const initialKind =
        KIND_TABS.find((tab) => presence[tab.kind])?.kind ??
        (nextWatched.length > 0 ? null : KIND_TABS[0]!.kind);
      const initialTab: ProfileTab =
        initialKind ?? (nextWatched.length > 0 ? 'watched' : nextReviews.length > 0 ? 'reviews' : 'recipe');

      if (initialKind) {
        const page = await fetchPublicCreatorProfile(trimmed, { kind: initialKind, limit: PAGE_SIZE });
        setProfile(page.profile);
        setItems(page.items);
        setNextCursor(page.nextCursor);
      } else {
        setProfile(found.profile);
        setItems([]);
        setNextCursor(null);
      }
      setKindPresence(presence);
      setActiveTab(initialTab);
      setSort(defaultSortForTab(initialTab));
      setQuery('');
      setMediaFilter('all');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load profile';
      if (/not found|404/i.test(message)) {
        setUnavailable(true);
        setProfile(null);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, [allowedAudience, key, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function selectTab(tab: ProfileTab) {
    if (!key.trim() || tab === activeTab) return;
    setActiveTab(tab);
    setLoadingMore(false);
    setError(null);
    setSort(defaultSortForTab(tab));
    if (tab !== 'watched' && tab !== 'reviews') setMediaFilter('all');
    if (tab === 'watched' || tab === 'reviews') {
      setItems([]);
      setNextCursor(null);
      return;
    }
    try {
      const page = await fetchPublicCreatorProfile(key.trim(), { kind: tab, limit: PAGE_SIZE });
      setItems(page.items);
      setNextCursor(page.nextCursor);
      setProfile(page.profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load items');
    }
  }

  async function loadMore() {
    if (!key.trim() || !nextCursor || loadingMore) return;
    if (activeTab === 'watched' || activeTab === 'reviews') return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await fetchPublicCreatorProfile(key.trim(), {
        kind: activeTab,
        limit: PAGE_SIZE,
        cursor: nextCursor,
      });
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load more');
    } finally {
      setLoadingMore(false);
    }
  }

  async function onReport() {
    const reason = reportReason.trim();
    if (!reason || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await reportCreatorProfile(key.trim(), reason);
      setReportOpen(false);
      setReportReason('');
      setMenuOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not report');
    } finally {
      setActionBusy(false);
    }
  }

  async function onBlock() {
    if (actionBusy) return;
    const ok = await confirmAction('Block this profile?', 'You won’t see their public profile or content.');
    if (!ok) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await blockCreatorProfile(key.trim());
      setMenuOpen(false);
      setUnavailable(true);
      setProfile(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not block');
    } finally {
      setActionBusy(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.root}>
        <View style={styles.content}>
          <BackLink label={back.label} onPress={back.onPress} />
          <LoadingState label="Loading profile" />
        </View>
      </View>
    );
  }

  if (unavailable || !profile) {
    return (
      <View style={styles.root}>
        <View style={styles.content}>
          <BackLink label={back.label} onPress={back.onPress} />
          <EmptyState title="This profile isn't available" body="It may be private, blocked, or no longer exist." />
          {error ? <ErrorBanner message={error} /> : null}
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <BackLink label={back.label} onPress={back.onPress} />

      <View style={styles.header}>
        <ProfileAvatar
          avatarUrl={profile.avatarPreset}
          avatarSource={profile.avatarSource}
          avatarGoogleUrl={profile.avatarGoogleUrl}
          avatarFacebookId={profile.avatarFacebookId}
          size={72}
        />
        <View style={styles.headerText}>
          <View style={styles.handleRow}>
            <Text style={styles.handle}>@{profile.handle}</Text>
            {profile.isVerified ? (
              <Text style={styles.verified} accessibilityLabel="Verified">
                ✓
              </Text>
            ) : null}
          </View>
          {isOwn ? (
            <Btn label="Edit profile" variant="secondary" onPress={() => setEditOpen(true)} />
          ) : user && !user.isDevBypass ? (
            <Pressable
              onPress={() => setMenuOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Profile actions"
              hitSlop={8}
              style={styles.menuBtn}>
              <Text style={styles.menuBtnLabel}>⋯</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {profile.bio ? (
        <Pressable
          disabled={!isOwn}
          onPress={isOwn ? () => setEditOpen(true) : undefined}
          accessibilityRole={isOwn ? 'button' : undefined}>
          <Text style={styles.bio}>{profile.bio}</Text>
        </Pressable>
      ) : isOwn ? (
        <Pressable onPress={() => setEditOpen(true)} accessibilityRole="button">
          <Text style={styles.bioPlaceholder}>Add bio</Text>
        </Pressable>
      ) : null}

      {profile.links.length > 0 ? (
        <View style={styles.links}>
          {profile.links.map((link) => (
            <Pressable
              key={link.url}
              onPress={() => void Linking.openURL(link.url)}
              onLongPress={isOwn ? () => setEditOpen(true) : undefined}
              accessibilityRole="link"
              style={styles.linkRow}>
              <Text style={styles.linkLabel} numberOfLines={1}>
                {link.label?.trim() || link.url.replace(/^https:\/\//i, '')}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : isOwn ? (
        <Pressable onPress={() => setEditOpen(true)} accessibilityRole="button" style={styles.linkRow}>
          <Text style={styles.bioPlaceholder}>Add links</Text>
        </Pressable>
      ) : null}

      <ErrorBanner message={error ?? actionError} />

      {visibleTabs.length > 0 ? (
        <View style={styles.tabs}>
          {visibleTabs.map((tab) => (
            <Pressable
              key={tab.id}
              onPress={() => void selectTab(tab.id)}
              style={[styles.tab, activeTab === tab.id && styles.tabActive]}>
              <Text style={[styles.tabLabel, activeTab === tab.id && styles.tabLabelActive]}>
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <EmptyState title="Nothing public yet" body="" />
      )}

      {visibleTabs.length > 0 ? (
        <View style={styles.toolbar}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder={
              activeTab === 'reviews'
                ? 'Search reviews'
                : activeTab === 'watched'
                  ? 'Search watched'
                  : `Search ${visibleTabs.find((tab) => tab.id === activeTab)?.label.toLowerCase() ?? 'items'}`
            }
          />
          <FilterBar>
            {isMediaTab ? (
              <FilterDropdown<MediaFilter>
                id="type"
                label="Type"
                value={mediaFilter}
                valueLabel={MEDIA_OPTIONS.find((option) => option.value === mediaFilter)?.label ?? 'All'}
                active={mediaFilter !== 'all'}
                open={openMenu === 'type'}
                options={MEDIA_OPTIONS}
                onToggle={toggleMenu}
                onSelect={pick(setMediaFilter)}
              />
            ) : null}
            <FilterDropdown<ProfileSort>
              id="sort"
              label="Sort"
              value={sort}
              valueLabel={sortOptions.find((option) => option.value === sort)?.label ?? 'Sort'}
              active={sort !== defaultSortForTab(activeTab)}
              open={openMenu === 'sort'}
              options={sortOptions}
              onToggle={toggleMenu}
              onSelect={pick(setSort)}
            />
          </FilterBar>
        </View>
      ) : null}

      {activeTab === 'watched' ? (
        <View style={styles.items}>
          {filteredWatched.length === 0 ? (
            <Text style={styles.emptyTab}>No watched titles</Text>
          ) : (
            filteredWatched.map((item) => {
              const poster = tmdbImageUrl(item.posterPath, 'w92');
              return (
                <View key={item.id} style={styles.itemRow}>
                  {poster ? <Image source={{ uri: poster }} style={styles.itemImage} /> : <View style={styles.itemImage} />}
                  <View style={styles.itemCopy}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.itemMeta} numberOfLines={1}>
                      {item.year ? `${item.year} · ` : ''}
                      {mediaTypeLabel(item.mediaType)}
                      {item.score != null ? ` · ${item.score}/10` : ''}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>
      ) : null}

      {activeTab === 'reviews' ? (
        <View style={styles.items}>
          {filteredReviews.length === 0 ? (
            <Text style={styles.emptyTab}>No reviews</Text>
          ) : (
            filteredReviews.map((review) => {
              const poster = tmdbImageUrl(review.posterPath, 'w92');
              return (
                <View key={review.id} style={styles.itemRow}>
                  {poster ? <Image source={{ uri: poster }} style={styles.itemImage} /> : <View style={styles.itemImage} />}
                  <View style={styles.itemCopy}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      {review.title?.trim() || (review.mediaType === 'tv' ? 'Series' : 'Movie')}
                    </Text>
                    <Text style={styles.itemMeta} numberOfLines={1}>
                      {review.year ? `${review.year} · ` : ''}
                      {mediaTypeLabel(review.mediaType)}
                      {` · ${review.score}/10`}
                    </Text>
                    {review.body ? <Text style={styles.reviewBody}>{review.body}</Text> : null}
                  </View>
                </View>
              );
            })
          )}
        </View>
      ) : null}

      {activeTab !== 'watched' && activeTab !== 'reviews' && visibleTabs.length > 0 ? (
        <View style={styles.items}>
          {filteredItems.length === 0 ? (
            <Text style={styles.emptyTab}>No items</Text>
          ) : (
            filteredItems.map((item) => (
              <Pressable
                key={`${item.kind}-${item.id}`}
                onPress={() => router.push(itemHref(item))}
                style={({ pressed }) => [styles.itemRow, pressed && styles.itemPressed]}>
                {item.imageUrl ? (
                  <Image source={{ uri: item.imageUrl }} style={styles.itemImage} />
                ) : (
                  <View style={styles.itemImage} />
                )}
                <View style={styles.itemCopy}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                </View>
                <Text style={styles.itemAction}>Open</Text>
              </Pressable>
            ))
          )}
          {nextCursor && !normalizedQuery ? (
            <Btn
              label={loadingMore ? 'Loading…' : 'Load more'}
              variant="secondary"
              busy={loadingMore}
              onPress={() => void loadMore()}
            />
          ) : null}
        </View>
      ) : null}

      <Sheet visible={menuOpen} title="Profile" onClose={() => setMenuOpen(false)}>
        <View style={styles.menuStack}>
          <Btn
            label="Report"
            variant="secondary"
            onPress={() => {
              setMenuOpen(false);
              setReportOpen(true);
            }}
          />
          <Btn label="Block" variant="danger" busy={actionBusy} onPress={() => void onBlock()} />
        </View>
      </Sheet>

      <Sheet visible={reportOpen} title="Report" onClose={() => setReportOpen(false)}>
        <View style={styles.menuStack}>
          <Field
            label="Reason"
            value={reportReason}
            onChangeText={setReportReason}
            placeholder="Why are you reporting this profile?"
            multiline
          />
          <Btn
            label="Submit report"
            busy={actionBusy}
            disabled={!reportReason.trim()}
            onPress={() => void onReport()}
          />
          <ErrorBanner message={actionError} />
        </View>
      </Sheet>

      {isOwn ? (
        <OwnPublicProfileEditSheet
          visible={editOpen}
          onClose={() => setEditOpen(false)}
          onChanged={() => void load()}
          onOpenAccountSettings={() => router.push(SETTINGS_HREF)}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: {
    padding: space.lg,
    gap: 16,
    paddingBottom: 48,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  headerText: { flex: 1, minWidth: 0, gap: 10 },
  handleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  handle: { color: colors.text, fontSize: 24, fontWeight: '800' },
  verified: { color: colors.accent, fontSize: 18, fontWeight: '800' },
  menuBtn: {
    alignSelf: 'flex-start',
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgElevated,
  },
  menuBtnLabel: { color: colors.text, fontSize: 18, fontWeight: '700', lineHeight: 20 },
  bio: { color: colors.text, fontSize: 15, lineHeight: 22 },
  bioPlaceholder: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  links: { gap: 8 },
  linkRow: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  linkLabel: { color: colors.accent, fontSize: 14, fontWeight: '600' },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  tabActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  tabLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  tabLabelActive: { color: colors.accent },
  toolbar: { gap: 10 },
  items: { gap: 10 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  itemPressed: { backgroundColor: colors.bgHover },
  itemImage: { width: 48, height: 64, borderRadius: 6, backgroundColor: colors.bgHover },
  itemCopy: { flex: 1, minWidth: 0, gap: 2 },
  itemTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  itemMeta: { color: colors.textMuted, fontSize: 12 },
  itemAction: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  reviewBody: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  emptyTab: { color: colors.textMuted, fontSize: 14 },
  menuStack: { gap: 12, paddingBottom: 12 },
});
