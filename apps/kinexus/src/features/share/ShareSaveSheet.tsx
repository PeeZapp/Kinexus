import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Btn, Field } from '@/src/features/household/ui';
import { Chip, Sheet } from '@/src/features/meals/meals-kit';
import { useReadlistSync } from '@/src/features/readlist/use-readlist-sync';
import type { LastUsedShareList, ShareListKind } from '@/src/features/share/share-target-last-list';
import { useShareInbox } from '@/src/features/share/use-share-inbox';
import { useStashSync } from '@/src/features/stash/use-stash-sync';
import { useWatchlistSync } from '@/src/features/stash/use-watchlist-sync';
import { colors, space } from '@/src/features/shell/theme';

const NEW_LIST = '__new__';
const NO_LIST = '__none__';

const COPY: Record<ShareListKind, { title: string; listWord: string; defaultNewName: string; openLabel: string }> = {
  saves: { title: 'Save link', listWord: 'Collection', defaultNewName: 'Saved', openLabel: 'Open Saves' },
  wishlist: { title: 'Add to wishlist', listWord: 'Wishlist', defaultNewName: 'Wishlist', openLabel: 'Open Wishlists' },
  watchlist: { title: 'Save for Watchlist', listWord: 'Watchlist', defaultNewName: 'Watchlist', openLabel: 'Open Watchlist' },
  readlist: { title: 'Save for Readlist', listWord: 'Readlist', defaultNewName: 'Readlist', openLabel: 'Open Readlist' },
};

export type ShareSaveResult = { kind: ShareListKind; list: LastUsedShareList | null };

export type ShareSaveSheetProps = {
  visible: boolean;
  kind: ShareListKind;
  url: string | null;
  text: string | null;
  previewTitle: string | null;
  lists: readonly LastUsedShareList[];
  initialList: LastUsedShareList | null;
  stash: ReturnType<typeof useStashSync>;
  watchlist: ReturnType<typeof useWatchlistSync>;
  readlist: ReturnType<typeof useReadlistSync>;
  onBack: () => void;
  onSaved: (result: ShareSaveResult) => void;
  onOpen: (result: ShareSaveResult) => void;
  onDone: () => void;
};

/** Text the user shared beyond the bare link (e.g. a caption), used to prefill the note. */
function extraText(text: string | null, url: string | null): string {
  if (!text) return '';
  const stripped = url ? text.split(url).join(' ') : text;
  return stripped.replace(/\s+/g, ' ').trim();
}

function priceText(value: number | null | undefined): string | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : undefined;
}

/**
 * "Save to…" step after picking Saves / Wishlist / Watchlist / Readlist from the share picker.
 * Shows the shared link, lets the user name it, pick (or create) a list, add a note, and save in place.
 */
export function ShareSaveSheet({
  visible,
  kind,
  url,
  text,
  previewTitle,
  lists,
  initialList,
  stash,
  watchlist,
  readlist,
  onBack,
  onSaved,
  onOpen,
  onDone,
}: ShareSaveSheetProps) {
  const copy = COPY[kind];
  const watchInbox = useShareInbox('watchlist');
  const readInbox = useShareInbox('readlist');

  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [listChoice, setListChoice] = useState<string>(NO_LIST);
  const [newListName, setNewListName] = useState('');
  const [looking, setLooking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<ShareSaveResult | null>(null);
  const [scraped, setScraped] = useState<{
    description?: string | null;
    imageUrl?: string | null;
    siteName?: string | null;
    faviconUrl?: string | null;
    linkType?: Parameters<typeof stash.createLink>[0]['linkType'];
    currentPrice?: number | null;
    originalPrice?: number | null;
    sku?: string | null;
  }>({});

  // Reset each time the sheet opens for a new share.
  useEffect(() => {
    if (!visible) return;
    setTitle(previewTitle ?? '');
    setNote(extraText(text, url));
    setNewListName('');
    setError(null);
    setSaved(null);
    setScraped({});
    if (initialList) setListChoice(initialList.id);
    else if (lists[0]) setListChoice(lists[0].id);
    else setListChoice(kind === 'saves' ? NO_LIST : NEW_LIST);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, kind, url]);

  // Fill the name (and wishlist price) from the page when we can.
  useEffect(() => {
    if (!visible || !url) return;
    if (kind !== 'saves' && kind !== 'wishlist') return;
    let cancelled = false;
    setLooking(true);
    void (async () => {
      try {
        if (kind === 'saves') {
          const link = await stash.scrapeLink(url);
          if (cancelled) return;
          setScraped({
            description: link.description,
            imageUrl: link.imageUrl,
            siteName: link.siteName,
            faviconUrl: link.faviconUrl,
            linkType: link.linkType,
          });
          if (link.title) setTitle((current) => current.trim() ? current : link.title ?? '');
        } else {
          const product = await stash.scrapeProduct(url);
          if (cancelled) return;
          setScraped({
            description: product.description,
            imageUrl: product.imageUrl,
            siteName: product.storeName,
            currentPrice: product.currentPrice,
            originalPrice: product.originalPrice,
            sku: product.sku,
          });
          if (product.title) setTitle((current) => current.trim() ? current : product.title ?? '');
        }
      } catch {
        // Lookup is a nicety; the user can still type a name.
      } finally {
        if (!cancelled) setLooking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, kind, url]);

  // Lists can arrive after the sheet opens (sync still loading).
  useEffect(() => {
    if (!visible || saved) return;
    if (listChoice === NEW_LIST && lists.length > 0 && !newListName.trim()) {
      setListChoice(initialList?.id ?? lists[0]!.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists]);

  const chosenList = useMemo(() => lists.find((list) => list.id === listChoice) ?? null, [listChoice, lists]);
  const needsUrl = kind === 'saves' || kind === 'wishlist';
  const canSave =
    !saving &&
    (!needsUrl || Boolean(url)) &&
    (kind !== 'wishlist' || Boolean(title.trim())) &&
    (listChoice !== NEW_LIST || Boolean(newListName.trim() || copy.defaultNewName));

  async function ensureList(): Promise<LastUsedShareList | null> {
    if (listChoice === NO_LIST) return null;
    if (listChoice !== NEW_LIST) return chosenList;
    const name = newListName.trim() || copy.defaultNewName;
    const share = { visibility: 'household' as const, personIds: [] as string[] };
    let id: string;
    if (kind === 'saves') id = await stash.createCollection(name, share);
    else if (kind === 'wishlist') id = await stash.createList(name, share, { kind: 'wishlist' });
    else if (kind === 'watchlist') id = await watchlist.createList(name, share);
    else id = await readlist.createList(name, share);
    return { id, name };
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const list = await ensureList();
      if (kind === 'saves') {
        await stash.createLink({
          url: url!,
          title: title.trim() || undefined,
          description: scraped.description ?? undefined,
          imageUrl: scraped.imageUrl ?? undefined,
          siteName: scraped.siteName ?? undefined,
          faviconUrl: scraped.faviconUrl ?? undefined,
          linkType: scraped.linkType,
          collectionId: list?.id ?? null,
          notes: note.trim() || undefined,
        });
      } else if (kind === 'wishlist') {
        await stash.createProduct({
          title: title.trim(),
          sourceUrl: url ?? undefined,
          currentPrice: priceText(scraped.currentPrice),
          originalPrice: priceText(scraped.originalPrice),
          imageUrl: scraped.imageUrl ?? undefined,
          storeName: scraped.siteName ?? undefined,
          description: scraped.description ?? undefined,
          sku: scraped.sku ?? undefined,
          notes: note.trim() || undefined,
          listId: list?.id ?? null,
        });
      } else {
        const inbox = kind === 'watchlist' ? watchInbox : readInbox;
        await inbox.add({ listId: list?.id ?? null, url, title: title.trim() || null, note: note.trim() || null });
      }
      const result = { kind, list };
      setSaved(result);
      onSaved(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save that');
    } finally {
      setSaving(false);
    }
  }

  if (saved) {
    const where = saved.list ? saved.list.name : kind === 'saves' ? 'Saves' : copy.listWord;
    const sortLater = kind === 'watchlist' || kind === 'readlist';
    return (
      <Sheet visible={visible} title="Saved" onClose={onDone}>
        <View style={styles.stack}>
          <Text style={styles.done}>Saved to {where}</Text>
          {sortLater ? (
            <Text style={styles.hint}>
              It is waiting under “To sort” on the {copy.listWord} page. Tap it there to find the real title.
            </Text>
          ) : null}
          <Btn label={copy.openLabel} onPress={() => onOpen(saved)} />
          <Btn label="Done" variant="ghost" onPress={onDone} />
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} title={copy.title} onClose={onBack}>
      <View style={styles.stack}>
        {url ? (
          <View style={styles.urlBox}>
            <Text style={styles.urlLabel}>Link</Text>
            <Text style={styles.url} numberOfLines={2} selectable>
              {url}
            </Text>
          </View>
        ) : needsUrl ? (
          <Text style={styles.error}>This share did not include a link, so it can’t be saved here.</Text>
        ) : null}

        <Field
          label={kind === 'wishlist' ? 'Item name' : kind === 'saves' ? 'Title' : 'What is it? (optional)'}
          value={title}
          onChangeText={setTitle}
          placeholder={looking ? 'Looking up the page…' : kind === 'watchlist' ? 'Movie or show name' : kind === 'readlist' ? 'Book name' : 'Name'}
        />

        <View style={styles.listBlock}>
          <Text style={styles.urlLabel}>{copy.listWord}</Text>
          <View style={styles.chips}>
            {kind === 'saves' ? (
              <Chip label="No collection" active={listChoice === NO_LIST} onPress={() => setListChoice(NO_LIST)} />
            ) : null}
            {lists.map((list) => (
              <Chip key={list.id} label={list.name} active={listChoice === list.id} onPress={() => setListChoice(list.id)} />
            ))}
            <Chip label="+ New" active={listChoice === NEW_LIST} onPress={() => setListChoice(NEW_LIST)} />
          </View>
          {listChoice === NEW_LIST ? (
            <Field
              label={`New ${copy.listWord.toLowerCase()} name`}
              value={newListName}
              onChangeText={setNewListName}
              placeholder={copy.defaultNewName}
            />
          ) : null}
        </View>

        <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Add a note" multiline />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Btn label="Save" onPress={() => void save()} busy={saving} disabled={!canSave} />
        <Btn label="Back" variant="ghost" onPress={onBack} disabled={saving} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.md },
  urlBox: { gap: 2 },
  urlLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  url: { color: colors.text, fontSize: 14 },
  listBlock: { gap: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  error: { color: colors.danger, fontSize: 14 },
  done: { color: colors.text, fontSize: 17, fontWeight: '700' },
  hint: { color: colors.textMuted, fontSize: 14 },
});
