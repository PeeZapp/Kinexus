import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import type { CreatorSearchHit } from '@kinexus/domain';

import {
  audienceLabel,
  canViewAudience,
  mediaTypeLabel,
  tmdbImageUrl,
  type WatchlistAudience,
  type WatchlistMediaType,
  type WatchlistSearchHit,
  type WatchlistTitle,
} from '@kinexus/domain';

import { searchCreators, creatorProfileHref } from '@/src/features/creators/creators-api';
import { Btn, Pill } from '@/src/features/household/ui';
import { ProfileAvatar } from '@/src/features/shell/ProfileAvatar';
import { PublicName } from '@/src/features/shell/PublicName';
import { EmptyState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { Sheet } from '@/src/features/meals/meals-kit';
import {
  deleteGlobalReview,
  fetchGlobalListBundle,
  fetchGlobalListsContainingTitles,
  fetchGlobalReviewsForTitle,
  fetchGlobalSharedCards,
  fetchTopRatedSocialTitles,
  fetchTopSocialCreators,
  rateGlobalList,
  searchGlobalListsByName,
  voteGlobalReview,
  type GlobalListMatchCard,
  type GlobalSharedListCard,
  type PublicSocialUser,
  type SocialCreatorCard,
  type SocialTitleCard,
  type WatchlistSocialReview,
} from '@/src/features/stash/watchlist-social';
import {
  loadWatchlistPersonMovies,
  searchWatchlistCatalog,
  searchWatchlistPeople,
  type WatchlistPersonCredit,
  type WatchlistPersonHit,
} from '@/src/features/stash/watchlist-api';
import { watchlistTitleFromRow } from '@/src/features/stash/watchlist-mappers';

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

type SocialTab = 'lists' | 'movies' | 'creators';

type SocialDrill =
  | {
      kind: 'person';
      person: WatchlistPersonHit;
      credits: WatchlistPersonCredit[];
      picked: WatchlistPersonCredit[];
    }
  | { kind: 'matches'; label: string; lists: GlobalListMatchCard[] };

const SOCIAL_TABS: { id: SocialTab; label: string }[] = [
  { id: 'lists', label: 'Lists' },
  { id: 'movies', label: 'Movies' },
  { id: 'creators', label: 'Creators' },
];

function titleKey(hit: { mediaType: string; tmdbId: number }) {
  return `${hit.mediaType}-${hit.tmdbId}`;
}

function SharedListCard({
  card,
  wide,
  onPress,
  matchCount,
}: {
  card: GlobalSharedListCard;
  wide?: boolean;
  onPress: () => void;
  matchCount?: number;
}) {
  const posters = card.samplePosterPaths.slice(0, 4);
  while (posters.length < 4) posters.push('');
  return (
    <Pressable onPress={onPress} style={[styles.card, wide && styles.cardWide]}>
      <View style={styles.strip}>
        {posters.map((path, index) => {
          const uri = path ? tmdbImageUrl(path, 'w185') : null;
          return uri ? (
            <Image key={`${card.id}-${path}-${index}`} source={{ uri }} style={styles.stripPoster} />
          ) : (
            <View key={`${card.id}-empty-${index}`} style={styles.stripPoster} />
          );
        })}
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {card.name}
        </Text>
        <Text style={styles.cardMeta} numberOfLines={2}>
          {card.itemCount} titles
          {card.averageScore != null ? ` · ${card.averageScore}/10` : ''}
          {matchCount != null ? ` · ${matchCount} match${matchCount === 1 ? '' : 'es'}` : ''}
          {` · ${audienceLabel(card.audience as WatchlistAudience)}`}
          {card.blurb ? ` · ${card.blurb}` : ''}
        </Text>
        <View style={styles.byAuthor}>
          <Text style={styles.byPrefix}>by </Text>
          <PublicName
            user={card.author}
            link
            style={styles.byName}
            primaryStyle={styles.includes}
            secondaryStyle={styles.byHandle}
          />
        </View>
      </View>
    </Pressable>
  );
}

function TitleHitRow({
  title,
  year,
  mediaType,
  posterPath,
  trailing,
  action,
  onPress,
}: {
  title: string;
  year: number | null;
  mediaType: WatchlistMediaType;
  posterPath: string | null;
  trailing?: string | null;
  action?: string;
  onPress: () => void;
}) {
  const poster = tmdbImageUrl(posterPath, 'w92');
  return (
    <Pressable onPress={onPress} style={styles.row}>
      {poster ? <Image source={{ uri: poster }} style={styles.poster} /> : <View style={styles.poster} />}
      <View style={styles.rowCopy}>
        <Text style={styles.hitName} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {year ? `${year} · ` : ''}
          {mediaTypeLabel(mediaType)}
          {trailing ? ` · ${trailing}` : ''}
        </Text>
      </View>
      {action ? <Text style={styles.includes}>{action}</Text> : null}
    </Pressable>
  );
}

export function GlobalListsSection({
  allowedAudience,
  viewerId,
  country,
  wide,
  onOpen,
  hideHeading,
}: {
  allowedAudience: WatchlistAudience;
  viewerId: string | null;
  country: string;
  wide?: boolean;
  onOpen: (id: string) => void;
  hideHeading?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<SocialTab>('lists');
  const [query, setQuery] = useState('');
  const [cards, setCards] = useState<GlobalSharedListCard[]>([]);
  const [movies, setMovies] = useState<SocialTitleCard[]>([]);
  const [creators, setCreators] = useState<SocialCreatorCard[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [profileHits, setProfileHits] = useState<CreatorSearchHit[]>([]);
  const [listNameHits, setListNameHits] = useState<GlobalSharedListCard[]>([]);
  const [titleHits, setTitleHits] = useState<WatchlistSearchHit[]>([]);
  const [peopleHits, setPeopleHits] = useState<WatchlistPersonHit[]>([]);
  const [drill, setDrill] = useState<SocialDrill | null>(null);
  const [drillBusy, setDrillBusy] = useState(false);

  const reloadShelf = useCallback(async () => {
    const [listRows, titleRows, creatorRows] = await Promise.all([
      fetchGlobalSharedCards({ viewerId }),
      fetchTopRatedSocialTitles(),
      fetchTopSocialCreators(),
    ]);
    setCards(
      listRows
        .filter((card) => canViewAudience(allowedAudience, card.audience as WatchlistAudience))
        .sort((a, b) => (b.averageScore ?? -1) - (a.averageScore ?? -1) || b.ratingCount - a.ratingCount),
    );
    setMovies(titleRows);
    setCreators(creatorRows);
  }, [allowedAudience, viewerId]);

  useEffect(() => {
    let cancelled = false;
    void reloadShelf()
      .then(() => {
        if (!cancelled) setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load social');
      });
    return () => {
      cancelled = true;
    };
  }, [reloadShelf]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2 || drill) {
      setProfileHits([]);
      setListNameHits([]);
      setTitleHits([]);
      setPeopleHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void Promise.all([
        searchCreators(trimmed, 8).catch(() => [] as CreatorSearchHit[]),
        searchGlobalListsByName({ query: trimmed, viewerId, allowedAudience }).catch(
          () => [] as GlobalSharedListCard[],
        ),
        searchWatchlistCatalog(trimmed, country).catch(() => [] as WatchlistSearchHit[]),
        searchWatchlistPeople(trimmed).catch(() => [] as WatchlistPersonHit[]),
      ])
        .then(([profiles, lists, titles, people]) => {
          if (cancelled) return;
          setProfileHits(profiles);
          setListNameHits(lists);
          setTitleHits(titles.slice(0, 12));
          setPeopleHits(people.slice(0, 8));
          setSearching(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setSearching(false);
          setError(err instanceof Error ? err.message : 'Search failed');
        });
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [allowedAudience, country, drill, query, viewerId]);

  const showPicker = query.trim().length >= 2 && !drill;

  async function openTitleLists(hit: WatchlistSearchHit) {
    setDrillBusy(true);
    setError(null);
    try {
      const lists = await fetchGlobalListsContainingTitles({
        titles: [{ tmdbId: hit.tmdbId, mediaType: hit.mediaType }],
        viewerId,
        allowedAudience,
      });
      setDrill({ kind: 'matches', label: hit.title, lists });
      setQuery('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not find lists for that title');
    } finally {
      setDrillBusy(false);
    }
  }

  async function openPersonCredits(person: WatchlistPersonHit) {
    setDrillBusy(true);
    setError(null);
    try {
      const payload = await loadWatchlistPersonMovies(person.id);
      setDrill({
        kind: 'person',
        person: { ...person, name: payload.name || person.name, profilePath: payload.profilePath ?? person.profilePath },
        credits: payload.results,
        picked: [],
      });
      setQuery('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load that person’s titles');
    } finally {
      setDrillBusy(false);
    }
  }

  async function findListsFromPicks(picked: WatchlistPersonCredit[], label: string) {
    if (picked.length === 0) return;
    setDrillBusy(true);
    setError(null);
    try {
      const lists = await fetchGlobalListsContainingTitles({
        titles: picked.map((hit) => ({ tmdbId: hit.tmdbId, mediaType: hit.mediaType })),
        viewerId,
        allowedAudience,
      });
      setDrill({ kind: 'matches', label, lists });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not find matching lists');
    } finally {
      setDrillBusy(false);
    }
  }

  const pickerEmpty =
    !searching &&
    profileHits.length === 0 &&
    listNameHits.length === 0 &&
    titleHits.length === 0 &&
    peopleHits.length === 0;

  return (
    <View style={styles.section}>
      {hideHeading ? null : (
        <View style={styles.heading}>
          <Text style={styles.kicker}>Social</Text>
        </View>
      )}

      <TextInput
        value={query}
        onChangeText={(value) => {
          setQuery(value);
          if (drill) setDrill(null);
        }}
        placeholder="People, lists, movies, directors, actors"
        placeholderTextColor={colors.textDim}
        style={styles.search}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
      />

      {!showPicker && !drill ? (
        <View style={styles.tabs}>
          {SOCIAL_TABS.map((item) => {
            const on = tab === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setTab(item.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[styles.tab, on && styles.tabOn]}>
                <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {drill?.kind === 'person' ? (
        <View style={styles.drill}>
          <Pressable onPress={() => setDrill(null)} accessibilityRole="button">
            <Text style={styles.includes}>← Search</Text>
          </Pressable>
          <Text style={styles.cardTitle}>{drill.person.name}</Text>
          <Text style={styles.cardMeta}>Pick titles, then find lists with the most matches</Text>
          <View style={styles.stackGap}>
            {drill.credits.map((credit) => {
              const key = titleKey(credit);
              const on = drill.picked.some((row) => titleKey(row) === key);
              return (
                <TitleHitRow
                  key={key}
                  title={credit.title}
                  year={credit.year}
                  mediaType={credit.mediaType}
                  posterPath={credit.posterPath}
                  trailing={credit.role}
                  action={on ? 'Selected' : 'Select'}
                  onPress={() => {
                    setDrill({
                      ...drill,
                      picked: on
                        ? drill.picked.filter((row) => titleKey(row) !== key)
                        : [...drill.picked, credit],
                    });
                  }}
                />
              );
            })}
          </View>
          <Btn
            label={drillBusy ? 'Finding…' : `Find lists (${drill.picked.length})`}
            busy={drillBusy}
            disabled={drill.picked.length === 0 || drillBusy}
            onPress={() => void findListsFromPicks(drill.picked, drill.person.name)}
          />
        </View>
      ) : null}

      {drill?.kind === 'matches' ? (
        <View style={styles.drill}>
          <Pressable onPress={() => setDrill(null)} accessibilityRole="button">
            <Text style={styles.includes}>← Search</Text>
          </Pressable>
          <Text style={styles.cardTitle}>Lists for {drill.label}</Text>
          {drill.lists.length === 0 ? (
            <EmptyState title="No lists yet" body="Nothing public contains those titles." />
          ) : (
            <View style={[styles.cards, wide && styles.cardsWide]}>
              {drill.lists.map((card) => (
                <SharedListCard
                  key={card.id}
                  card={card}
                  wide={wide}
                  matchCount={card.matchCount}
                  onPress={() => onOpen(card.id)}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}

      {showPicker ? (
        <View style={styles.picker}>
          {searching ? <Text style={styles.cardMeta}>Searching…</Text> : null}
          {pickerEmpty ? <EmptyState title="No matches" body="Try another name, handle, or title." /> : null}

          {profileHits.length > 0 ? (
            <View style={styles.resultGroup}>
              <Text style={styles.label}>People</Text>
              {profileHits.map((hit) => (
                <Pressable
                  key={hit.permanentId}
                  onPress={() => router.push(creatorProfileHref(hit.handle) as Href)}
                  style={styles.profileRow}>
                  <ProfileAvatar avatarUrl={hit.avatarPreset} size={36} />
                  <Text style={styles.hitName} numberOfLines={1}>
                    @{hit.handle}
                  </Text>
                  {hit.isVerified ? <Text style={styles.includes}>✓</Text> : null}
                  <Text style={styles.includes}>Open</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {listNameHits.length > 0 ? (
            <View style={styles.resultGroup}>
              <Text style={styles.label}>Lists</Text>
              {listNameHits.map((card) => (
                <Pressable key={card.id} onPress={() => onOpen(card.id)} style={styles.row}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.hitName} numberOfLines={1}>
                      {card.name}
                    </Text>
                    <Text style={styles.cardMeta} numberOfLines={1}>
                      {card.itemCount} titles · by {card.alias}
                    </Text>
                  </View>
                  <Text style={styles.includes}>Open</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {titleHits.length > 0 ? (
            <View style={styles.resultGroup}>
              <Text style={styles.label}>Titles</Text>
              {titleHits.map((hit) => (
                <TitleHitRow
                  key={titleKey(hit)}
                  title={hit.title}
                  year={hit.year}
                  mediaType={hit.mediaType}
                  posterPath={hit.posterPath}
                  trailing={hit.director ? `Dir. ${hit.director}` : null}
                  action={drillBusy ? '…' : 'Lists'}
                  onPress={() => void openTitleLists(hit)}
                />
              ))}
            </View>
          ) : null}

          {peopleHits.length > 0 ? (
            <View style={styles.resultGroup}>
              <Text style={styles.label}>Directors & actors</Text>
              {peopleHits.map((person) => {
                const photo = tmdbImageUrl(person.profilePath, 'w92');
                return (
                  <Pressable
                    key={person.id}
                    onPress={() => void openPersonCredits(person)}
                    style={styles.row}
                    disabled={drillBusy}>
                    {photo ? (
                      <Image source={{ uri: photo }} style={styles.personPoster} />
                    ) : (
                      <View style={styles.personPoster} />
                    )}
                    <View style={styles.rowCopy}>
                      <Text style={styles.hitName} numberOfLines={1}>
                        {person.name}
                      </Text>
                    </View>
                    <Text style={styles.includes}>{drillBusy ? '…' : 'Titles'}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {!showPicker && !drill && tab === 'lists' ? (
        cards.length === 0 ? (
          <EmptyState title="No shared lists yet" body="" />
        ) : (
          <View style={[styles.cards, wide && styles.cardsWide]}>
            {cards.map((card) => (
              <SharedListCard key={card.id} card={card} wide={wide} onPress={() => onOpen(card.id)} />
            ))}
          </View>
        )
      ) : null}

      {!showPicker && !drill && tab === 'movies' ? (
        movies.length === 0 ? (
          <EmptyState title="No rated titles yet" body="Needs at least 10 public reviews." />
        ) : (
          <View style={styles.stackGap}>
            {movies.map((movie) => (
              <TitleHitRow
                key={titleKey(movie)}
                title={movie.title}
                year={movie.year}
                mediaType={movie.mediaType}
                posterPath={movie.posterPath}
                trailing={`${movie.averageScore}/10 · ${movie.reviewCount} reviews`}
                action="Lists"
                onPress={() =>
                  void openTitleLists({
                    tmdbId: movie.tmdbId,
                    mediaType: movie.mediaType,
                    title: movie.title,
                    year: movie.year,
                    overview: null,
                    posterPath: movie.posterPath,
                    backdropPath: null,
                    imdbId: null,
                  })
                }
              />
            ))}
          </View>
        )
      ) : null}

      {!showPicker && !drill && tab === 'creators' ? (
        creators.length === 0 ? (
          <EmptyState title="No creators yet" body="" />
        ) : (
          <View style={styles.stackGap}>
            {creators.map((row) => (
              <Pressable
                key={row.user.id}
                onPress={() => router.push(creatorProfileHref(row.user.username?.trim() || row.user.globalHandle) as Href)}
                style={styles.profileRow}>
                <ProfileAvatar avatarUrl={row.user.avatarUrl} size={40} />
                <View style={styles.rowCopy}>
                  <PublicName user={row.user} primaryStyle={styles.hitName} secondaryStyle={styles.cardMeta} />
                  <Text style={styles.cardMeta}>
                    {row.sharedListCount} list{row.sharedListCount === 1 ? '' : 's'}
                    {` · ${row.publicWatchedCount} watched`}
                  </Text>
                </View>
                <Text style={styles.includes}>Open</Text>
              </Pressable>
            ))}
          </View>
        )
      ) : null}
    </View>
  );
}

export function GlobalListSheet({
  visible,
  listId,
  allowedAudience,
  viewerId,
  onClose,
  onOpenList,
  onAddTitle,
}: {
  visible: boolean;
  listId: string | null;
  allowedAudience: WatchlistAudience;
  viewerId: string | null;
  onClose: () => void;
  onOpenList?: (listId: string) => void;
  onAddTitle: (hit: {
    tmdbId: number;
    mediaType: WatchlistMediaType;
    title: string;
    year: number | null;
    overview: string | null;
    posterPath: string | null;
    backdropPath: string | null;
    imdbId: string | null;
  }) => void;
}) {
  const [name, setName] = useState('Shared list');
  const [blurb, setBlurb] = useState<string | null>(null);
  const [author, setAuthor] = useState<PublicSocialUser | null>(null);
  const [authorId, setAuthorId] = useState<string | null>(null);
  const [averageScore, setAverageScore] = useState<number | null>(null);
  const [myScore, setMyScore] = useState<number | null>(null);
  const [titles, setTitles] = useState<WatchlistTitle[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!listId) return;
    const [bundle, cards] = await Promise.all([
      fetchGlobalListBundle(listId),
      fetchGlobalSharedCards({ viewerId }),
    ]);
    if (!bundle.list) return;
    const card = cards.find((row) => row.id === listId) ?? null;
    setName(bundle.list.name);
    setBlurb(bundle.list.blurb);
    setAuthor(card?.author ?? null);
    setAuthorId(card?.createdBy ?? bundle.list.created_by ?? null);
    setAverageScore(card?.averageScore ?? null);
    setMyScore(card?.myScore ?? null);
    setTitles(
      bundle.titles
        .map(watchlistTitleFromRow)
        .filter((title) => !title.audience || canViewAudience(allowedAudience, title.audience)),
    );
  }, [allowedAudience, listId, viewerId]);

  useEffect(() => {
    if (!visible || !listId) return;
    let cancelled = false;
    void reload()
      .then(() => {
        if (!cancelled) setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load that list');
      });
    return () => {
      cancelled = true;
    };
  }, [listId, reload, visible]);

  return (
    <Sheet visible={visible} title={name} onClose={onClose} wide>
      <View style={styles.stack}>
        {blurb ? <Text style={styles.blurb}>{blurb}</Text> : null}
        <View style={styles.wrap}>
          <Text style={styles.cardMeta}>
            {titles.length} titles
            {averageScore != null ? ` · ${averageScore}/10` : ''}
          </Text>
          {author && authorId ? (
            <View style={styles.byAuthor}>
              <Text style={styles.byPrefix}>by </Text>
              <PublicName
                user={author}
                link
                style={styles.byName}
                primaryStyle={styles.includes}
                secondaryStyle={styles.byHandle}
              />
            </View>
          ) : null}
        </View>
        <Text style={styles.label}>Rate this list</Text>
        <View style={styles.wrap}>
          {SCORES.map((value) => (
            <Pill
              key={value}
              label={String(value)}
              active={myScore === value}
              onPress={() => {
                if (!viewerId || !listId) return;
                setBusy(true);
                void rateGlobalList({ listId, userId: viewerId, score: value })
                  .then(reload)
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not rate that list'))
                  .finally(() => setBusy(false));
              }}
            />
          ))}
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {titles.length === 0 ? (
          <EmptyState title="Nothing to show" body="This list is empty or fully age-restricted for you." />
        ) : (
          titles.map((title) => {
            const poster = tmdbImageUrl(title.posterPath, 'w92');
            return (
              <View key={title.id} style={styles.row}>
                {poster ? <Image source={{ uri: poster }} style={styles.poster} /> : <View style={styles.poster} />}
                <View style={styles.rowCopy}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {title.title}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {title.year ? `${title.year} · ` : ''}
                    {title.mediaType === 'tv' ? 'Series' : 'Movie'}
                  </Text>
                </View>
                <Btn
                  label="Add"
                  variant="secondary"
                  disabled={busy}
                  onPress={() =>
                    onAddTitle({
                      tmdbId: title.tmdbId,
                      mediaType: title.mediaType,
                      title: title.title,
                      year: title.year,
                      overview: title.overview,
                      posterPath: title.posterPath,
                      backdropPath: title.backdropPath,
                      imdbId: title.imdbId,
                    })
                  }
                />
              </View>
            );
          })
        )}
      </View>
    </Sheet>
  );
}

export function GlobalReviewsBlock({
  tmdbId,
  mediaType,
  userId,
  busy,
  onBusy,
  refreshKey = 0,
  onOwnReview,
}: {
  tmdbId: number;
  mediaType: WatchlistMediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  userId: string | null;
  allowedAudience: WatchlistAudience;
  onOpenList?: (listId: string) => void;
  busy?: boolean;
  onBusy?: (busy: boolean) => void;
  refreshKey?: number;
  onOwnReview?: (review: { score: number; body: string | null; updatedAt: string } | null) => void;
}) {
  const [average, setAverage] = useState<number | null>(null);
  const [reviews, setReviews] = useState<WatchlistSocialReview[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function reload() {
    const data = await fetchGlobalReviewsForTitle(tmdbId, mediaType, userId);
    setAverage(data.average);
    setReviews(data.reviews);
    const mine = userId ? data.reviews.find((review) => review.userId === userId) : null;
    onOwnReview?.(mine ? { score: mine.score, body: mine.body, updatedAt: mine.updatedAt } : null);
  }

  useEffect(() => {
    let cancelled = false;
    void reload()
      .then(() => {
        if (cancelled) return;
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load reviews');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaType, refreshKey, tmdbId, userId]);

  async function run(action: () => Promise<void>) {
    onBusy?.(true);
    try {
      await action();
      await reload();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that');
    } finally {
      onBusy?.(false);
    }
  }

  return (
    <View style={styles.publicBlock}>
      <View style={styles.publicHead}>
        <Text style={styles.publicLabel}>Public</Text>
        {average != null ? <Text style={styles.publicAvg}>{average}</Text> : null}
      </View>
      {reviews.length === 0 ? <Text style={styles.publicEmpty}>No public scores yet.</Text> : null}
      {reviews.map((review) => (
        <View key={review.id} style={styles.publicRow}>
          <View style={styles.publicPerson}>
            <PublicName
              user={review.author}
              link
              style={styles.publicAlias}
              primaryStyle={styles.publicAliasText}
              secondaryStyle={styles.byHandle}
            />
            <Text style={styles.publicScore}>{review.score}</Text>
          </View>
          {review.body ? (
            <Text style={styles.publicBody} numberOfLines={2}>
              {review.body}
            </Text>
          ) : null}
          <View style={styles.publicVotes}>
            <Pressable
              onPress={() => {
                if (!userId || busy) return;
                void run(() => voteGlobalReview({ userId, reviewId: review.id, vote: 1 }));
              }}
              disabled={!userId || busy}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ selected: review.myVote === 1 }}>
              <Text style={[styles.publicVote, review.myVote === 1 && styles.publicVoteOn]}>▲ {review.upvotes}</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!userId || busy) return;
                void run(() => voteGlobalReview({ userId, reviewId: review.id, vote: -1 }));
              }}
              disabled={!userId || busy}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ selected: review.myVote === -1 }}>
              <Text style={[styles.publicVote, review.myVote === -1 && styles.publicVoteDown]}>▼ {review.downvotes}</Text>
            </Pressable>
            {userId && review.userId === userId ? (
              <Pressable
                onPress={() => void run(() => deleteGlobalReview(review.id))}
                disabled={busy}
                hitSlop={6}
                accessibilityRole="button">
                <Text style={styles.publicRemove}>Remove</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12, marginTop: 8 },
  heading: { gap: 4 },
  kicker: { color: colors.text, fontSize: 18, fontWeight: '800' },
  blurb: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  search: {
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    color: colors.text,
    paddingHorizontal: 12,
    fontSize: 15,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  tab: {
    flex: 1,
    minHeight: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabOn: { backgroundColor: colors.accentSoft },
  tabLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  tabLabelOn: { color: colors.accent },
  picker: { gap: 14 },
  resultGroup: { gap: 8 },
  drill: { gap: 12 },
  stackGap: { gap: 8 },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  personPoster: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bg },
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
  strip: { flexDirection: 'row', height: 132, backgroundColor: colors.bgHover },
  stripPoster: { flex: 1, height: '100%', backgroundColor: colors.bg },
  cardBody: { gap: 4, padding: 12 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  cardMeta: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  includes: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  byAuthor: { flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: 0 },
  byPrefix: { color: colors.accent, fontSize: 13, fontWeight: '700', lineHeight: 18 },
  byName: { flexShrink: 1, minWidth: 0 },
  byHandle: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
  stack: { gap: 12, paddingBottom: space.lg },
  preview: { gap: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  hitName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  reviewRow: { gap: 6, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  error: { color: colors.danger, fontSize: 13 },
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
  publicBlock: { gap: 6 },
  publicHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  publicLabel: {
    color: colors.textDim,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  publicAvg: { color: colors.text, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  publicEmpty: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  publicRow: {
    gap: 4,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  publicPerson: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  publicAlias: { flex: 1, minWidth: 0 },
  publicAliasText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  publicScore: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  publicBody: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  publicVotes: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  publicVote: { color: colors.textMuted, fontSize: 13, fontWeight: '700', minHeight: 28, lineHeight: 28 },
  publicVoteOn: { color: colors.accent },
  publicVoteDown: { color: colors.danger },
  publicRemove: { color: colors.danger, fontSize: 13, fontWeight: '700', minHeight: 28, lineHeight: 28 },
});
