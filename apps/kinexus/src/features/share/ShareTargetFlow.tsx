import { useEffect, useMemo, useState } from 'react';
import type { Href } from 'expo-router';

import {
  canEditList,
  canEditShared,
  canManageReadlist,
  canManageWatchlist,
  isWatchlistListImportUrl,
  type ShareTarget,
  type ShareTargetGuess,
} from '@kinexus/domain';

import { useReadlistSync } from '@/src/features/readlist/use-readlist-sync';
import { ShareSaveSheet, type ShareSaveResult } from '@/src/features/share/ShareSaveSheet';
import { ShareTargetPicker, type ShareTargetPickerLists } from '@/src/features/share/ShareTargetPicker';
import type { ShareIntentFile } from '@/src/features/share/share-intent-route';
import { handoffShareTarget, type ShareTargetRouter } from '@/src/features/share/share-target-handlers';
import {
  shareListKind,
  writeLastUsedShareList,
  type LastUsedShareList,
  type ShareListKind,
} from '@/src/features/share/share-target-last-list';
import { filterShareTargetsByEnabledModules } from '@/src/features/shell/module-pages';
import { useStashSync } from '@/src/features/stash/use-stash-sync';
import { useWatchlistSync } from '@/src/features/stash/use-watchlist-sync';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useModulePrefs } from '@/src/lib/use-module-prefs';

const LIST_PAGES: Record<ShareListKind, string> = {
  saves: '/lists/saves',
  wishlist: '/lists/wishlists',
  watchlist: '/lists/watchlist',
  readlist: '/lists/readlist',
};

export type ShareTargetFlowProps = {
  guess: ShareTargetGuess;
  files: ShareIntentFile[] | null;
  router: ShareTargetRouter;
  /** Called once the share has been consumed (saved or handed off). */
  onConsumed?: () => void;
  onCancel: () => void;
};

/**
 * Share picker → (for Saves / Wishlist / Watchlist / Readlist) a "Save to…" sheet that saves in place,
 * otherwise a hand-off to the existing import screen.
 */
export function ShareTargetFlow({ guess, files, router, onConsumed, onCancel }: ShareTargetFlowProps) {
  const { user } = useAuth();
  const { people, role } = useHousehold();
  const { enabledKeys } = useModulePrefs();
  const watchlist = useWatchlistSync();
  const readlist = useReadlistSync();
  const stash = useStashSync();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState<{ kind: ShareListKind; list: LastUsedShareList | null } | null>(null);

  const filteredGuess = useMemo<ShareTargetGuess>(
    () => ({
      ...guess,
      targets: filterShareTargetsByEnabledModules(guess.targets, enabledKeys),
    }),
    [enabledKeys, guess],
  );

  useEffect(() => {
    if (filteredGuess.targets.length === 0) onCancel();
  }, [filteredGuess.targets.length, onCancel]);

  const access = useMemo(() => {
    const userId = user?.id ?? null;
    const personId = people.find((person) => person.userId === userId)?.id ?? null;
    return { role, userId, personId };
  }, [people, role, user?.id]);

  const lists = useMemo<ShareTargetPickerLists>(
    () => ({
      watchlist: watchlist.lists
        .filter((list) => list.kind === 'custom' && canManageWatchlist(list, access))
        .map((list) => ({ id: list.id, name: list.name })),
      readlist: readlist.lists
        .filter((list) => canManageReadlist(list, access))
        .map((list) => ({ id: list.id, name: list.name })),
      wishlist: stash.lists
        .filter((list) => list.kind === 'wishlist' && canEditList(list, access))
        .map((list) => ({ id: list.id, name: list.name })),
      // Same edit filter as in-app Saves — view-only collections cannot accept new links.
      saves: stash.collections
        .filter((collection) =>
          canEditShared({
            ...access,
            createdBy: collection.createdBy,
            visibility: collection.visibility,
            personIds: collection.personIds,
          }),
        )
        .map((collection) => ({ id: collection.id, name: collection.name })),
    }),
    [access, readlist.lists, stash.collections, stash.lists, watchlist.lists],
  );

  async function onPick(input: { target: ShareTarget; list: LastUsedShareList | null }) {
    const kind = files?.length ? null : shareListKind(input.target);
    const watchlistImport =
      kind === 'watchlist' && filteredGuess.url && isWatchlistListImportUrl(filteredGuess.url);
    if (kind && !watchlistImport) {
      setSaving({ kind, list: input.list });
      return;
    }
    setBusy(true);
    try {
      onConsumed?.();
      await handoffShareTarget(
        {
          target: input.target,
          url: filteredGuess.url,
          text: filteredGuess.text,
          list: input.list,
          files,
        },
        router,
      );
    } finally {
      setBusy(false);
    }
  }

  function onSaved(result: ShareSaveResult) {
    onConsumed?.();
    if (result.list) void writeLastUsedShareList(result.kind, result.list);
  }

  function onOpen(result: ShareSaveResult) {
    router.replace({
      pathname: LIST_PAGES[result.kind],
      params: result.list ? { listId: result.list.id } : {},
    } as Href);
  }

  if (saving) {
    return (
      <ShareSaveSheet
        visible
        kind={saving.kind}
        url={filteredGuess.url}
        text={filteredGuess.text}
        previewTitle={filteredGuess.preview.title}
        lists={lists[saving.kind] ?? []}
        initialList={saving.list}
        stash={stash}
        watchlist={watchlist}
        readlist={readlist}
        onBack={() => setSaving(null)}
        onSaved={onSaved}
        onOpen={onOpen}
        onDone={() => router.replace('/' as Href)}
      />
    );
  }

  if (filteredGuess.targets.length === 0) return null;

  return (
    <ShareTargetPicker
      visible
      guess={filteredGuess}
      lists={lists}
      busy={busy}
      onCancel={onCancel}
      onPick={(next) => void onPick(next)}
    />
  );
}
