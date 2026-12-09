import { type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { EmptyState } from '@/src/features/shell/states';
import { colors, space } from '@/src/features/shell/theme';
import { ListBackLink, PrimaryActions, StashChrome } from '@/src/features/stash/StashShared';
import { WatchlistHome } from '@/src/features/stash/watchlist/WatchlistHome';
import type { WatchlistLayoutProps } from '@/src/features/stash/watchlist/WatchlistLayout';
import {
  WatchlistAttribution,
  WatchlistCard,
  WatchlistDetailToolbar,
  WatchlistIdeaActions,
} from '@/src/features/stash/watchlist/WatchlistShared';
import { CuratedListDetail } from '@/src/features/stash/watchlist/CuratedLists';

export type { WatchlistLayoutProps };

function DetailShell({ desktop, children }: { desktop: boolean; children: ReactNode }) {
  return (
    <ScrollView
      style={styles.shell}
      contentContainerStyle={[styles.shellContent, desktop && styles.shellContentDesktop]}>
      {children}
    </ScrollView>
  );
}

export function WatchlistDesktop(props: WatchlistLayoutProps) {
  if (props.curatedList) {
    return (
      <DetailShell desktop>
        <CuratedListDetail
          list={props.curatedList}
          onBack={props.onCloseCurated}
          onOpenTitle={props.onOpenCuratedTitle}
          savedKeys={props.curatedSavedKeys}
        />
      </DetailShell>
    );
  }

  if (!props.selectedListId) {
    return (
      <StashChrome desktop>
        <WatchlistHome props={props} wide />
      </StashChrome>
    );
  }

  const canSettings = Boolean(props.onSettings && props.canManageList(props.selectedListId));

  return (
    <DetailShell desktop>
      <ListBackLink label="Watchlists" onPress={props.onBack} />
      <WatchlistIdeaActions
        onLookup={props.onLookup}
        onNext={props.onWhatNext}
        onSurprise={props.onSurprise}
        onLike={props.onLikeThis}
        onServices={props.onServices}
        servicesLabel={props.servicesLabel}
        disabled={!props.online}
      />
      <View style={styles.titleRow}>
        <Text style={styles.listTitle} numberOfLines={1}>
          {props.selectedListName}
        </Text>
        <Text style={styles.meta}>
          {props.entries.length} · {props.country}
        </Text>
      </View>
      <PrimaryActions
        addLabel="Add title"
        onAdd={props.onAddTitle}
        onImport={props.previewOnly ? undefined : props.onImport}
        onExport={props.onExport}
        exportLabel={props.exportLabel}
        disabled={!props.online || Boolean(props.previewOnly)}
      />
      {props.previewOnly ? <Text style={styles.previewHint}>Preview only</Text> : null}

      <WatchlistDetailToolbar
        catalogQuery={props.catalogQuery}
        setCatalogQuery={props.setCatalogQuery}
        catalogHits={props.catalogHits}
        catalogSearching={props.catalogSearching}
        catalogMessage={props.catalogMessage}
        catalogPeople={props.catalogPeople}
        catalogPersonId={props.catalogPersonId}
        catalogPersonName={props.catalogPersonName}
        onCatalogPersonId={props.onCatalogPersonId}
        addingKey={props.addingKey}
        onListKeys={props.onListKeys}
        onPickHit={props.onPickHit}
        searchPlaceholder={props.searchPlaceholder}
        showStatus={props.showStatus}
        addLabel={props.catalogAddLabel}
        onListLabel={props.catalogOnListLabel}
        listQuery={props.listQuery}
        setListQuery={props.setListQuery}
        findInList={props.findInList}
        onToggleFindInList={props.onToggleFindInList}
        status={props.status}
        setStatus={props.setStatus}
        mediaType={props.mediaType}
        setMediaType={props.setMediaType}
        providerId={props.providerId}
        setProviderId={props.setProviderId}
        providerOptions={props.providerOptions}
        onSettings={canSettings ? () => props.onSettings?.(props.selectedListId!) : undefined}
        online={props.online && !props.previewOnly}
      />

      {props.entries.length === 0 ? (
        <EmptyState
          title={props.listQuery.trim() ? 'No matches' : 'Nothing here yet'}
          body={props.listQuery.trim() ? 'Nothing in this list matches that search.' : props.emptyItems}
        />
      ) : (
        <View style={styles.grid}>
          {props.entries.map((entry) => (
            <WatchlistCard
              key={entry.item.id}
              entry={entry}
              reviews={props.reviewsFor(entry.title.id)}
              scoreLine={props.scoreFor(entry.title.id)}
              wide
              onPress={() => props.onOpen(entry)}
            />
          ))}
        </View>
      )}
      <WatchlistAttribution country={props.country} provider={props.previewOnly ? 'trakt' : 'tmdb'} />
    </DetailShell>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.bg },
  shellContent: { padding: space.md, gap: 14, paddingBottom: 48 },
  shellContentDesktop: { paddingHorizontal: 48, paddingTop: 16, maxWidth: 1200 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  listTitle: { color: colors.text, fontSize: 22, fontWeight: '800', flexShrink: 1 },
  meta: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  previewHint: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
});
