import { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { mediaTypeLabel, tmdbImageUrl } from '@kinexus/domain';

import { Btn, Pill } from '@/src/features/household/ui';
import { PrivateSplit } from '@/src/features/shell/PrivateSection';
import { EmptyState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import {
  ActionRow,
  MoreActionsSheet,
  type MoreAction,
} from '@/src/features/stash/StashShared';
import type { WatchlistLayoutProps } from '@/src/features/stash/watchlist/WatchlistLayout';
import { WatchlistListCard, WatchedHomeSection } from '@/src/features/stash/watchlist/WatchlistShared';
import { CuratedListSection } from '@/src/features/stash/watchlist/CuratedLists';
import { GlobalListsSection } from '@/src/features/stash/watchlist/GlobalSocial';
import {
  dismissStreamingServicesNudge,
  loadStreamingServicesNudgeDismissed,
} from '@/src/features/stash/watchlist-prefs';
import { useAuth } from '@/src/lib/auth';

export type WatchlistHomeTab = 'lists' | 'watched' | 'curated' | 'social';

const HOME_TABS: { id: WatchlistHomeTab; label: string }[] = [
  { id: 'lists', label: 'Your lists' },
  { id: 'watched', label: 'Watched' },
  { id: 'curated', label: 'Curated' },
  { id: 'social', label: 'Social' },
];

function catalogKey(hit: { mediaType: string; tmdbId: number }) {
  return `${hit.mediaType}-${hit.tmdbId}`;
}

export function WatchlistHomeTabs({
  value,
  onChange,
}: {
  value: WatchlistHomeTab;
  onChange: (tab: WatchlistHomeTab) => void;
}) {
  return (
    <View style={styles.tabs}>
      {HOME_TABS.map((tab) => {
        const on = tab.id === value;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onChange(tab.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[styles.tab, on && styles.tabOn]}>
            <Text style={[styles.tabLabel, on && styles.tabLabelOn]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function ListsSearch({ props }: { props: WatchlistLayoutProps }) {
  const showResults = props.catalogQuery.trim().length >= 2;
  const writeDisabled = !props.online || Boolean(props.previewOnly);

  return (
    <View style={styles.searchBlock}>
      <TextInput
        value={props.catalogQuery}
        onChangeText={props.setCatalogQuery}
        placeholder="Search your lists or add a title"
        placeholderTextColor={colors.textDim}
        style={styles.search}
        autoCapitalize="none"
        autoCorrect={false}
        clearButtonMode="while-editing"
        editable={props.online}
      />
      {showResults ? (
        <View style={styles.results}>
          {props.homeListMatches.length > 0 ? (
            <View style={styles.resultGroup}>
              <Text style={styles.resultKicker}>In your lists</Text>
              {props.homeListMatches.map((entry) => {
                const poster = tmdbImageUrl(entry.title.posterPath, 'w92');
                return (
                  <Pressable
                    key={entry.item.id}
                    onPress={() => props.onOpen(entry)}
                    style={styles.hit}>
                    {poster ? (
                      <Image source={{ uri: poster }} style={styles.hitPoster} />
                    ) : (
                      <View style={styles.hitPoster} />
                    )}
                    <View style={styles.hitCopy}>
                      <Text style={styles.hitName} numberOfLines={1}>
                        {entry.title.title}
                      </Text>
                      <Text style={styles.hitMeta} numberOfLines={1}>
                        {entry.list.name}
                        {entry.title.year ? ` · ${entry.title.year}` : ''}
                        {` · ${mediaTypeLabel(entry.title.mediaType)}`}
                      </Text>
                    </View>
                    <Text style={styles.hitAction}>Open</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <View style={styles.resultGroup}>
            {props.homeListMatches.length > 0 ? (
              <Text style={styles.resultKicker}>Add to a list</Text>
            ) : null}
            {props.catalogSearching && props.catalogHits.length === 0 ? (
              <Text style={styles.resultStatus}>Searching…</Text>
            ) : null}
            {!props.catalogSearching && props.catalogMessage ? (
              <Text style={styles.resultStatus}>{props.catalogMessage}</Text>
            ) : null}
            {props.catalogPeople.length > 1 ? (
              <View style={styles.peoplePills}>
                {props.catalogPeople.map((person) => (
                  <Pill
                    key={person.id}
                    label={person.name}
                    active={person.id === props.catalogPersonId}
                    onPress={() => props.onCatalogPersonId(person.id)}
                  />
                ))}
              </View>
            ) : null}
            {props.catalogPersonName && props.catalogHits.length > 0 ? (
              <Text style={styles.resultStatus}>Movies with {props.catalogPersonName}</Text>
            ) : null}
            {props.catalogHits.map((hit) => {
              const key = catalogKey(hit);
              const onList = props.onListKeys.has(key);
              const adding = props.addingKey === key;
              const poster = tmdbImageUrl(hit.posterPath, 'w92');
              return (
                <Pressable
                  key={key}
                  onPress={() => props.onPickHit(hit)}
                  disabled={writeDisabled || adding}
                  style={styles.hit}>
                  {poster ? (
                    <Image source={{ uri: poster }} style={styles.hitPoster} />
                  ) : (
                    <View style={styles.hitPoster} />
                  )}
                  <View style={styles.hitCopy}>
                    <Text style={styles.hitName} numberOfLines={1}>
                      {hit.title}
                    </Text>
                    <Text style={styles.hitMeta} numberOfLines={1}>
                      {hit.year ? `${hit.year} · ` : ''}
                      {mediaTypeLabel(hit.mediaType)}
                      {hit.role ? ` · ${hit.role}` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.hitAction, onList && styles.hitActionDone]}>
                    {adding ? 'Adding…' : onList ? 'Open' : 'Add'}
                  </Text>
                </Pressable>
              );
            })}
            {!props.catalogSearching &&
            props.catalogHits.length === 0 &&
            props.homeListMatches.length === 0 &&
            !props.catalogMessage ? (
              <Text style={styles.resultStatus}>No titles matched.</Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function ServicesSetupBanner({
  visible,
  onSet,
  onDismiss,
}: {
  visible: boolean;
  onSet: () => void;
  onDismiss: () => void;
}) {
  if (!visible) return null;
  return (
    <View style={styles.servicesBanner}>
      <Text style={styles.servicesBannerText}>Set streaming services for better recommendations</Text>
      <View style={styles.servicesBannerActions}>
        <Pressable onPress={onSet} accessibilityRole="button">
          <Text style={styles.servicesBannerSet}>Set</Text>
        </Pressable>
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss">
          <Text style={styles.servicesBannerDismiss}>Dismiss</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function WatchlistHome({ props, wide }: { props: WatchlistLayoutProps; wide?: boolean }) {
  const { user } = useAuth();
  const tab = props.homeTab;
  const setTab = props.setHomeTab;
  const [findOpen, setFindOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [servicesNudgeDismissed, setServicesNudgeDismissed] = useState(true);

  useEffect(() => {
    if (!user || props.servicesSet) {
      setServicesNudgeDismissed(true);
      return;
    }
    let cancelled = false;
    void loadStreamingServicesNudgeDismissed(user.id).then((dismissed) => {
      if (!cancelled) setServicesNudgeDismissed(dismissed);
    });
    return () => {
      cancelled = true;
    };
  }, [props.servicesSet, user]);

  const findActions: MoreAction[] = [
    { label: 'Look up', onPress: props.onLookup },
    { label: 'What next', onPress: props.onWhatNext },
    { label: 'Surprise me', onPress: props.onSurprise },
    { label: 'Something like this', onPress: props.onLikeThis },
  ];

  const moreActions: MoreAction[] = [];
  if (!props.previewOnly && props.onImport) {
    moreActions.push({ label: 'Import', onPress: props.onImport });
  }
  if (props.onExport) {
    moreActions.push({ label: props.exportLabel ?? 'Export', onPress: props.onExport });
  }
  moreActions.push({ label: 'Services', onPress: props.onServices });

  const writeDisabled = !props.online || Boolean(props.previewOnly);
  const showServicesNudge = !props.servicesSet && !servicesNudgeDismissed && !props.previewOnly;

  return (
    <>
      <WatchlistHomeTabs value={tab} onChange={setTab} />

      {tab === 'lists' ? (
        <>
          <ActionRow>
            <Btn
              label="New list"
              onPress={props.onAddList}
              disabled={writeDisabled}
              compact
              style={styles.actionBtn}
            />
            <Btn
              label="Find"
              variant="secondary"
              onPress={() => setFindOpen(true)}
              disabled={!props.online}
              compact
              style={styles.actionBtn}
            />
            <Btn
              label={moreOpen ? 'More ▴' : 'More ▾'}
              variant="secondary"
              onPress={() => setMoreOpen(true)}
              disabled={!props.online}
              compact
              style={styles.actionBtn}
            />
          </ActionRow>
          <ServicesSetupBanner
            visible={showServicesNudge}
            onSet={props.onServices}
            onDismiss={() => {
              setServicesNudgeDismissed(true);
              if (user) void dismissStreamingServicesNudge(user.id);
            }}
          />
          {props.previewOnly ? <Text style={styles.previewHint}>Preview only</Text> : null}
          <ListsSearch props={props} />
          {props.listCards.length === 0 ? (
            <EmptyState title="No watchlists yet" body={props.emptyLists} />
          ) : (
            <PrivateSplit
              items={props.listCards}
              render={(cards) => (
                <View style={wide ? styles.listGrid : styles.listStack}>
                  {cards.map((list) => (
                    <WatchlistListCard
                      key={list.id}
                      list={list}
                      wide={wide}
                      onPress={() => props.onOpenList(list.id)}
                      onSettings={
                        props.onSettings && props.canManageList(list.id)
                          ? () => props.onSettings?.(list.id)
                          : undefined
                      }
                    />
                  ))}
                </View>
              )}
            />
          )}
          <MoreActionsSheet
            visible={findOpen}
            onClose={() => setFindOpen(false)}
            title="Find"
            actions={findActions}
          />
          <MoreActionsSheet visible={moreOpen} onClose={() => setMoreOpen(false)} actions={moreActions} />
        </>
      ) : null}

      {tab === 'watched' ? (
        <WatchedHomeSection
          cards={props.watchedCards}
          query={props.watchedQuery}
          setQuery={props.setWatchedQuery}
          mediaType={props.watchedMediaType}
          setMediaType={props.setWatchedMediaType}
          hits={props.watchedHits}
          searching={props.watchedSearching}
          message={props.watchedMessage}
          people={props.watchedPeople}
          personId={props.watchedPersonId}
          personName={props.watchedPersonName}
          onPersonId={props.onWatchedPersonId}
          onPick={props.onPickWatched}
          onOpenList={props.onOpenList}
          online={props.online}
          wide={wide}
          hideHeading
        />
      ) : null}

      {tab === 'curated' ? (
        <CuratedListSection
          query={props.curatedQuery}
          setQuery={props.setCuratedQuery}
          mediaType={props.curatedMediaType}
          setMediaType={props.setCuratedMediaType}
          matches={props.curatedMatches}
          pinned={props.curatedPinned}
          wide={wide}
          onOpen={props.onOpenCurated}
          hideHeading
        />
      ) : null}

      {tab === 'social' ? (
        <GlobalListsSection
          allowedAudience={props.allowedAudience}
          viewerId={props.viewerId}
          country={props.country}
          wide={wide}
          onOpen={props.onOpenGlobalList}
          hideHeading
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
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
  listStack: { gap: space.md },
  listGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  actionBtn: { flexGrow: 1, flexBasis: '30%', minWidth: 96 },
  servicesBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
  },
  servicesBannerText: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '600' },
  servicesBannerActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  servicesBannerSet: { color: colors.accent, fontSize: 13, fontWeight: '800' },
  servicesBannerDismiss: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  previewHint: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  searchBlock: { gap: 8 },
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
  results: {
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgElevated,
    padding: 8,
  },
  resultGroup: { gap: 6 },
  resultKicker: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 6,
    paddingTop: 2,
  },
  resultStatus: { color: colors.textMuted, fontSize: 13, paddingHorizontal: 8, paddingVertical: 6 },
  peoplePills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 6, paddingVertical: 4 },
  hit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: radius.sm,
  },
  hitPoster: { width: 36, height: 52, borderRadius: 4, backgroundColor: colors.bg },
  hitCopy: { flex: 1, minWidth: 0, gap: 2 },
  hitName: { color: colors.text, fontSize: 14, fontWeight: '700' },
  hitMeta: { color: colors.textMuted, fontSize: 12 },
  hitAction: { color: colors.accent, fontSize: 13, fontWeight: '800', paddingHorizontal: 8 },
  hitActionDone: { color: colors.textDim, fontWeight: '700' },
});
