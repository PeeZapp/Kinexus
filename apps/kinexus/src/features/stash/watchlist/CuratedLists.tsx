import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  curatedWatchlistMediaType,
  mediaTypeLabel,
  tmdbImageUrl,
  watchlistTitleKey,
  type CuratedWatchlist,
  type CuratedWatchlistMatch,
  type CuratedWatchlistTitle,
  type WatchlistMediaType,
  type WeeklyCuratedList,
  type WatchlistSearchHit,
} from '@kinexus/domain';

import { EmptyState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { ListBackLink } from '@/src/features/stash/StashShared';

const MEDIA_TABS: { id: WatchlistMediaType; label: string }[] = [
  { id: 'tv', label: 'TV' },
  { id: 'movie', label: 'Movies' },
];

export function curatedTitleHit(title: CuratedWatchlistTitle): WatchlistSearchHit {
  return {
    tmdbId: title.tmdbId,
    mediaType: title.mediaType,
    title: title.title,
    year: title.year || null,
    overview: null,
    posterPath: title.posterPath || null,
    backdropPath: null,
    imdbId: null,
  };
}

export function CuratedListSection({
  query,
  setQuery,
  mediaType,
  setMediaType,
  matches,
  wide,
  onOpen,
  hideHeading,
  pinned = [],
}: {
  query: string;
  setQuery: (value: string) => void;
  mediaType: WatchlistMediaType;
  setMediaType: (value: WatchlistMediaType) => void;
  matches: readonly CuratedWatchlistMatch[];
  wide?: boolean;
  onOpen: (id: string) => void;
  hideHeading?: boolean;
  /** Weekly-updated lists pinned above the hand-picked shelves. */
  pinned?: readonly CuratedWatchlistMatch[];
}) {
  const filtered = matches.filter((match) => curatedWatchlistMediaType(match.list) === mediaType);
  const pinnedFiltered = pinned.filter((match) => curatedWatchlistMediaType(match.list) === mediaType);

  return (
    <View style={styles.section}>
      {hideHeading ? null : (
        <View style={styles.heading}>
          <Text style={styles.kicker}>Curated lists</Text>
        </View>
      )}
      <View style={styles.mediaTabs}>
        {MEDIA_TABS.map((tab) => {
          const on = tab.id === mediaType;
          return (
            <Pressable
              key={tab.id}
              onPress={() => setMediaType(tab.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[styles.mediaTab, on && styles.mediaTabOn]}>
              <Text style={[styles.mediaTabLabel, on && styles.mediaTabLabelOn]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search lists or titles"
        placeholderTextColor={colors.textDim}
        style={styles.search}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />
      {pinnedFiltered.length > 0 ? (
        <View style={styles.pinned}>
          <View style={styles.pinnedHeading}>
            <Text style={styles.pinnedTitle}>This week</Text>
            <Text style={styles.cardMeta}>Updated every Sunday night</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pinnedRow}>
            {pinnedFiltered.map((match) => (
              <CuratedListCard
                key={match.list.id}
                match={match}
                pinned
                onPress={() => onOpen(match.list.id)}
              />
            ))}
          </ScrollView>
          <Text style={styles.pinnedTitle}>Hand-picked</Text>
        </View>
      ) : null}
      {filtered.length === 0 && pinnedFiltered.length === 0 ? (
        <EmptyState title="No lists match" body="Try another search, or switch TV and Movies." />
      ) : filtered.length === 0 ? (
        <EmptyState title="No hand-picked lists match" body="Try another search, or switch TV and Movies." />
      ) : (
        <View style={[styles.cards, wide && styles.cardsWide]}>
          {filtered.map((match) => (
            <CuratedListCard key={match.list.id} match={match} wide={wide} onPress={() => onOpen(match.list.id)} />
          ))}
        </View>
      )}
    </View>
  );
}

function CuratedListCard({
  match,
  wide,
  pinned,
  onPress,
}: {
  match: CuratedWatchlistMatch;
  wide?: boolean;
  pinned?: boolean;
  onPress: () => void;
}) {
  const posters = match.list.titles.slice(0, 4);
  return (
    <Pressable onPress={onPress} style={[styles.card, wide && styles.cardWide, pinned && styles.cardPinned]}>
      <View style={styles.strip}>
        {posters.map((title) => {
          const uri = tmdbImageUrl(title.posterPath, 'w185');
          return uri ? (
            <Image key={watchlistTitleKey(title.mediaType, title.tmdbId)} source={{ uri }} style={styles.stripPoster} />
          ) : (
            <View key={watchlistTitleKey(title.mediaType, title.tmdbId)} style={styles.stripPoster} />
          );
        })}
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {match.list.name}
        </Text>
        <Text style={styles.cardMeta} numberOfLines={2}>
          {match.list.titles.length} titles · {match.list.blurb}
        </Text>
        {match.matchedTitles.length > 0 ? (
          <Text style={styles.includes} numberOfLines={2}>
            Includes {match.matchedTitles.join(', ')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function CuratedListDetail({
  list,
  onBack,
  onOpenTitle,
  savedKeys,
}: {
  list: CuratedWatchlist;
  onBack: () => void;
  onOpenTitle: (hit: WatchlistSearchHit) => void;
  savedKeys: ReadonlySet<string>;
}) {
  const weekly = isWeeklyList(list) ? list : null;
  return (
    <View style={styles.detail}>
      <ListBackLink label="Watchlists" onPress={onBack} />
      <Text style={styles.detailTitle}>{list.name}</Text>
      <Text style={styles.blurb}>{list.blurb}</Text>
      <Text style={styles.cardMeta}>
        {list.titles.length} titles · Open one to read about it, then add it to a watchlist.
      </Text>
      {weekly ? <Text style={styles.cardMeta}>Updated {weeklyDateLabel(weekly.weekOf)}</Text> : null}
      <View style={styles.rows}>
        {list.titles.map((title, index) => {
          const key = watchlistTitleKey(title.mediaType, title.tmdbId);
          const saved = savedKeys.has(key);
          const poster = tmdbImageUrl(title.posterPath, 'w92');
          const move = weekly?.movement[key] ?? null;
          return (
            <Pressable key={key} onPress={() => onOpenTitle(curatedTitleHit(title))} style={styles.row}>
              {weekly ? <Text style={styles.rank}>{index + 1}</Text> : null}
              {poster ? <Image source={{ uri: poster }} style={styles.poster} /> : <View style={styles.poster} />}
              <View style={styles.rowCopy}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {title.title}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {title.year ? `${title.year} · ` : ''}
                  {mediaTypeLabel(title.mediaType)}
                  {move ? <Text style={move.startsWith('▼') ? styles.moveDown : styles.moveUp}> · {move}</Text> : null}
                </Text>
              </View>
              <Text style={[styles.action, saved && styles.actionDone]}>{saved ? 'Saved' : 'Details'}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function isWeeklyList(list: CuratedWatchlist): list is WeeklyCuratedList {
  return (list as Partial<WeeklyCuratedList>).weekly === true;
}

function weeklyDateLabel(weekOf: string): string {
  const date = new Date(`${weekOf}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return 'this week';
  return date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

const styles = StyleSheet.create({
  section: { gap: 12, marginTop: 8 },
  heading: { gap: 4 },
  kicker: { color: colors.text, fontSize: 18, fontWeight: '800' },
  blurb: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  mediaTabs: {
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  mediaTab: {
    flex: 1,
    minHeight: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  mediaTabOn: { backgroundColor: colors.accentSoft },
  mediaTabLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  mediaTabLabelOn: { color: colors.accent },
  search: {
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    color: colors.text,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
  },
  cards: { gap: space.md },
  cardsWide: { flexDirection: 'row', flexWrap: 'wrap' },
  card: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
    minWidth: 0,
  },
  cardWide: { width: 320 },
  cardPinned: { width: 240 },
  pinned: { gap: 10 },
  pinnedHeading: { gap: 2 },
  pinnedTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  pinnedRow: { gap: space.md, paddingRight: space.md },
  rank: { width: 22, color: colors.textMuted, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  moveUp: { color: colors.accent, fontWeight: '800' },
  moveDown: { color: colors.textDim, fontWeight: '800' },
  strip: { flexDirection: 'row', height: 132, backgroundColor: colors.bgHover },
  stripPoster: { flex: 1, height: '100%', backgroundColor: colors.bg },
  cardBody: { gap: 4, padding: 12 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  cardMeta: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  includes: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  detail: { gap: 12 },
  detailTitle: { color: colors.text, fontSize: 22, fontWeight: '800' },
  rows: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  poster: { width: 36, height: 52, borderRadius: 4, backgroundColor: colors.bg },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  action: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  actionDone: { color: colors.textDim },
});
