import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import {
  CHECKLIST_CATEGORIES,
  CHECKLIST_PRIORITIES,
  CHECKLIST_RECURRENCES,
  STASH_LIST_EMOJIS,
  STASH_LIST_THEMES,
  categoryLabel,
  dueDatePresets,
  formatListLabel,
  formatMoney,
  detailNote,
  linkTypeLabel,
  normalizeListEmoji,
  normalizeListTheme,
  priorityLabel,
  recurrenceLabel,
  SAVED_LINK_STATUSES,
  SAVED_LINK_TYPES,
  todayIso,
  type HouseholdPerson,
  type SavedLink,
  type SavedLinkCollection,
  type StashList,
  type StashListItem,
  type StashListItemPriority,
  type StashListRecurrence,
  type StashListVisibility,
  type StashProduct,
} from '@kinexus/domain';

import { IsoDatePicker } from '@/src/features/household/IsoDatePicker';
import { OptionTiles } from '@/src/features/household/option-tiles';
import { Btn, Field } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import { StashPhoto } from '@/src/features/stash/StashShared';
import type { ChecklistItemDraft, LinkDraft, ListIdentityDraft, ListShareDraft, ProductDraft } from '@/src/features/stash/use-stash-sync';
import { colors, radius, space } from '@/src/features/shell/theme';

const DUE_YEAR_MIN = new Date().getFullYear() - 1;
const DUE_YEAR_MAX = new Date().getFullYear() + 10;

type ChecklistExtraSection = 'due' | 'repeat' | 'assigned' | 'category' | 'priority';

function openUrl(url: string) {
  if (!url) return;
  void Linking.openURL(url);
}

function CollapsibleSection({
  label,
  summary,
  open,
  onToggle,
  children,
}: {
  label: string;
  summary?: string | null;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <View style={styles.collapse}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.collapseHead, pressed && styles.collapseHeadPressed]}>
        <Text style={styles.collapseLabel}>{label}</Text>
        <View style={styles.collapseRight}>
          {!open && summary ? (
            <Text style={styles.collapseSummary} numberOfLines={1}>
              {summary}
            </Text>
          ) : null}
          <Text style={styles.collapseChev}>{open ? '▴' : '▾'}</Text>
        </View>
      </Pressable>
      {open ? <View style={styles.collapseBody}>{children}</View> : null}
    </View>
  );
}

export function SharePicker({
  share,
  onChange,
  people,
  allowGlobal,
}: {
  share: ListShareDraft;
  onChange: (share: ListShareDraft) => void;
  people: HouseholdPerson[];
  /** Watchlists can be shared with every signed-in Kinexus user. */
  allowGlobal?: boolean;
}) {
  function setVisibility(visibility: ListShareDraft['visibility']) {
    onChange({ visibility, personIds: visibility === 'people' ? share.personIds : [] });
  }
  function togglePerson(id: string) {
    const on = share.personIds.includes(id);
    onChange({
      visibility: 'people',
      personIds: on ? share.personIds.filter((item) => item !== id) : [...share.personIds, id],
    });
  }
  return (
    <View style={styles.stackInner}>
      <OptionTiles
        label="Who can see this"
        rows={[
          {
            key: 'household',
            label: 'Whole family',
            active: share.visibility === 'household',
            onPress: () => setVisibility('household'),
          },
          {
            key: 'private',
            label: 'Private',
            active: share.visibility === 'private',
            onPress: () => setVisibility('private'),
          },
          {
            key: 'people',
            label: 'Specific people',
            active: share.visibility === 'people',
            onPress: () => setVisibility('people'),
          },
          ...(allowGlobal
            ? [
                {
                  key: 'global',
                  label: 'Everyone',
                  active: share.visibility === 'global',
                  onPress: () => setVisibility('global'),
                },
              ]
            : []),
        ]}
      />
      {share.visibility === 'people' ? (
        people.length === 0 ? (
          <Text style={styles.meta}>Add people in Settings first, then share a list with them.</Text>
        ) : (
          <OptionTiles
            label="People"
            rows={people.map((person) => ({
              key: person.id,
              label: person.name,
              active: share.personIds.includes(person.id),
              onPress: () => togglePerson(person.id),
            }))}
          />
        )
      ) : null}
      {share.visibility === 'private' ? (
        <Text style={styles.meta}>Only you and the household owner can see this.</Text>
      ) : null}
      {share.visibility === 'global' ? (
        <Text style={styles.meta}>
          Anyone on Kinexus can browse this list. Age limits still hide it from younger household members.
        </Text>
      ) : null}
    </View>
  );
}

function ListIdentityPicker({
  identity,
  onChange,
}: {
  identity: ListIdentityDraft;
  onChange: (identity: ListIdentityDraft) => void;
}) {
  return (
    <View style={styles.stackInner}>
      <Text style={styles.label}>Emoji</Text>
      <View style={styles.wrap}>
        {STASH_LIST_EMOJIS.map((emoji) => {
          const active = identity.emoji === emoji;
          return (
            <Pressable
              key={emoji}
              onPress={() => onChange({ ...identity, emoji })}
              style={[styles.emojiChip, active && styles.emojiChipOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}>
              <Text style={styles.emojiChipText}>{emoji}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>Theme</Text>
      <View style={styles.wrap}>
        {STASH_LIST_THEMES.map((theme) => {
          const active = identity.theme === theme.color;
          return (
            <Pressable
              key={theme.id}
              onPress={() => onChange({ ...identity, theme: theme.color })}
              style={[styles.themeChip, { backgroundColor: theme.color }, active && styles.themeChipOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={theme.id}
            />
          );
        })}
      </View>
    </View>
  );
}

export function AddListSheet({
  visible,
  title,
  people = [],
  showShare = false,
  showIdentity = true,
  defaultShare,
  defaultIdentity,
  placeholder = 'Birthday ideas',
  onClose,
  onSave,
  busy,
  error,
}: {
  visible: boolean;
  title: string;
  people?: HouseholdPerson[];
  showShare?: boolean;
  showIdentity?: boolean;
  defaultShare?: ListShareDraft;
  defaultIdentity?: ListIdentityDraft;
  placeholder?: string;
  onClose: () => void;
  onSave: (name: string, share: ListShareDraft, identity: ListIdentityDraft) => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [name, setName] = useState('');
  const [share, setShare] = useState<ListShareDraft>(defaultShare ?? { visibility: 'household', personIds: [] });
  const [identity, setIdentity] = useState<ListIdentityDraft>({
    emoji: normalizeListEmoji(defaultIdentity?.emoji),
    theme: normalizeListTheme(defaultIdentity?.theme),
  });
  useEffect(() => {
    if (!visible) return;
    setName('');
    setShare(defaultShare ?? { visibility: 'household', personIds: [] });
    setIdentity({
      emoji: normalizeListEmoji(defaultIdentity?.emoji),
      theme: normalizeListTheme(defaultIdentity?.theme),
    });
  }, [visible]);
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <View style={styles.stack}>
        <Field label="Name" value={name} onChangeText={setName} placeholder={placeholder} autoCapitalize="words" />
        {showIdentity ? <ListIdentityPicker identity={identity} onChange={setIdentity} /> : null}
        {showShare ? <SharePicker share={share} onChange={setShare} people={people} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Btn
          label="Create list"
          onPress={() => void onSave(name, share, identity)}
          busy={busy}
          disabled={!name.trim() || (showShare && share.visibility === 'people' && share.personIds.length === 0)}
        />
      </View>
    </Sheet>
  );
}

export function ListSettingsSheet({
  visible,
  name,
  onNameChange,
  share,
  onShareChange,
  identity,
  onIdentityChange,
  people,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
  showIdentity = true,
}: {
  visible: boolean;
  name: string;
  onNameChange: (v: string) => void;
  share: ListShareDraft;
  onShareChange: (share: ListShareDraft) => void;
  identity: ListIdentityDraft;
  onIdentityChange: (identity: ListIdentityDraft) => void;
  people: HouseholdPerson[];
  onClose: () => void;
  onSave: () => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
  showIdentity?: boolean;
}) {
  return (
    <Sheet visible={visible} title="List settings" onClose={onClose}>
      <View style={styles.stack}>
        <Field label="Name" value={name} onChangeText={onNameChange} />
        {showIdentity ? <ListIdentityPicker identity={identity} onChange={onIdentityChange} /> : null}
        <SharePicker share={share} onChange={onShareChange} people={people} />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Btn
          label="Save"
          onPress={() => void onSave()}
          busy={busy}
          disabled={!name.trim() || (share.visibility === 'people' && share.personIds.length === 0)}
        />
        {onDelete ? <Btn label="Delete list" variant="danger" onPress={() => void onDelete()} /> : null}
      </View>
    </Sheet>
  );
}

export function ChecklistItemSheet({
  visible,
  item,
  people = [],
  chooseList = false,
  lists,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
}: {
  visible: boolean;
  item: StashListItem | null;
  people?: HouseholdPerson[];
  chooseList?: boolean;
  lists?: readonly StashList[];
  onClose: () => void;
  onSave: (draft: ChecklistItemDraft, listId?: string) => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [priority, setPriority] = useState<StashListItemPriority>(0);
  const [dueOn, setDueOn] = useState<string | null>(null);
  const [recurrence, setRecurrence] = useState<StashListRecurrence>('none');
  const [assignedPersonId, setAssignedPersonId] = useState<string | null>(null);
  const [listId, setListId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [openExtras, setOpenExtras] = useState<Partial<Record<ChecklistExtraSection, boolean>>>({});
  const today = todayIso();
  const presets = dueDatePresets(today);
  const listChoices = lists ?? [];
  const singleListId = listChoices.length === 1 ? listChoices[0].id : null;

  useEffect(() => {
    if (!visible) return;
    setTitle(item?.title ?? '');
    setNotes(item?.notes ?? '');
    setCategory(item?.category ?? null);
    setPriority(item?.priority ?? 0);
    setDueOn(item?.dueOn ?? null);
    setRecurrence(item?.recurrence ?? 'none');
    setAssignedPersonId(item?.assignedPersonId ?? null);
    setListId(singleListId);
    setLocalError(null);
    setOpenExtras({});
  }, [item, singleListId, visible]);

  function chooseDue(next: string | null) {
    setDueOn(next);
  }

  function toggleExtra(section: ChecklistExtraSection) {
    setOpenExtras((current) => ({ ...current, [section]: !current[section] }));
  }

  async function save() {
    let nextDue = dueOn;
    if (recurrence !== 'none' && !nextDue) nextDue = today;
    if (chooseList && !listId) {
      setLocalError('Choose a list for this item');
      return;
    }
    setLocalError(null);
    await onSave(
      { title, notes, category, priority, dueOn: nextDue, recurrence, assignedPersonId },
      chooseList ? (listId ?? undefined) : undefined,
    );
  }

  const presetMatch = presets.find((preset) => preset.dueOn === dueOn);
  const dueSummary = dueOn ? (presetMatch?.label ?? dueOn) : 'None';
  const assignedSummary = assignedPersonId
    ? (people.find((person) => person.id === assignedPersonId)?.name ?? 'Anyone')
    : 'Anyone';

  return (
    <Sheet visible={visible} title={item ? 'Edit item' : 'Add item'} onClose={onClose}>
      <View style={styles.stack}>
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="Milk, take bins out…" autoCapitalize="sentences" />
        <Field
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional details"
          autoCapitalize="sentences"
          multiline
          numberOfLines={4}
        />
        {chooseList && !item ? (
          listChoices.length === 0 ? (
            <Text style={styles.meta}>Create a list first, then you can add items to it.</Text>
          ) : (
            <OptionTiles
              label="Add to list"
              rows={listChoices.map((list) => ({
                key: list.id,
                label: `${normalizeListEmoji(list.emoji)} ${formatListLabel(list, listChoices)}`,
                active: listId === list.id,
                onPress: () => setListId(list.id),
              }))}
            />
          )
        ) : null}
        <CollapsibleSection
          label="Due"
          summary={dueSummary}
          open={Boolean(openExtras.due)}
          onToggle={() => toggleExtra('due')}>
          <OptionTiles
            rows={[
              ...presets.map((preset) => ({
                key: preset.id,
                label: preset.label,
                active: dueOn === preset.dueOn,
                onPress: () => chooseDue(preset.dueOn),
              })),
              ...(dueOn && !presetMatch
                ? [{ key: `custom-${dueOn}`, label: dueOn, active: true as const, onPress: undefined }]
                : []),
            ]}
          />
          <IsoDatePicker
            label="Specific date"
            value={dueOn}
            onChange={chooseDue}
            optional
            minYear={DUE_YEAR_MIN}
            maxYear={DUE_YEAR_MAX}
            yearOrder="asc"
          />
        </CollapsibleSection>
        <CollapsibleSection
          label="Repeat"
          summary={recurrenceLabel(recurrence)}
          open={Boolean(openExtras.repeat)}
          onToggle={() => toggleExtra('repeat')}>
          <OptionTiles
            rows={CHECKLIST_RECURRENCES.map((entry) => ({
              key: entry.id,
              label: entry.label,
              active: recurrence === entry.id,
              onPress: () => setRecurrence(entry.id),
            }))}
          />
        </CollapsibleSection>
        <CollapsibleSection
          label="Assigned to"
          summary={assignedSummary}
          open={Boolean(openExtras.assigned)}
          onToggle={() => toggleExtra('assigned')}>
          <OptionTiles
            rows={[
              {
                key: 'anyone',
                label: 'Anyone',
                active: !assignedPersonId,
                onPress: () => setAssignedPersonId(null),
              },
              ...people.map((person) => ({
                key: person.id,
                label: person.name,
                active: assignedPersonId === person.id,
                onPress: () => setAssignedPersonId(person.id),
              })),
            ]}
          />
          {people.length === 0 ? <Text style={styles.meta}>Add people in Settings to assign chores.</Text> : null}
        </CollapsibleSection>
        <CollapsibleSection
          label="Category"
          summary={categoryLabel(category) || 'None'}
          open={Boolean(openExtras.category)}
          onToggle={() => toggleExtra('category')}>
          <OptionTiles
            rows={[
              {
                key: 'none',
                label: 'None',
                active: !category,
                onPress: () => setCategory(null),
              },
              ...CHECKLIST_CATEGORIES.map((entry) => ({
                key: entry.id,
                label: entry.label,
                active: category === entry.id,
                onPress: () => setCategory(entry.id),
              })),
            ]}
          />
        </CollapsibleSection>
        <CollapsibleSection
          label="Priority"
          summary={priorityLabel(priority)}
          open={Boolean(openExtras.priority)}
          onToggle={() => toggleExtra('priority')}>
          <OptionTiles
            rows={CHECKLIST_PRIORITIES.map((entry) => ({
              key: entry.id,
              label: entry.label,
              active: priority === entry.id,
              onPress: () => setPriority(entry.id),
            }))}
          />
        </CollapsibleSection>
        {localError || error ? <Text style={styles.error}>{localError ?? error}</Text> : null}
        <Btn
          label={item ? 'Save item' : 'Add item'}
          onPress={() => void save()}
          busy={busy}
          disabled={!title.trim() || (chooseList && !item && !listId)}
        />
        {item && dueOn !== today ? (
          <Btn
            label="Add to today"
            variant="secondary"
            onPress={() => {
              chooseDue(today);
              void onSave({
                title,
                notes,
                category,
                priority,
                dueOn: today,
                recurrence,
                assignedPersonId,
              });
            }}
            busy={busy}
            disabled={!title.trim() || busy}
          />
        ) : null}
        {item && onDelete ? <Btn label="Delete item" variant="danger" onPress={() => void onDelete()} /> : null}
      </View>
    </Sheet>
  );
}

export function AddProductSheet({
  visible,
  lists,
  defaultListId,
  initialUrl,
  onClose,
  onScrape,
  onSave,
  busy,
  error,
}: {
  visible: boolean;
  lists: StashList[];
  defaultListId: string | null;
  initialUrl?: string | null;
  onClose: () => void;
  onScrape: (url: string) => Promise<ProductDraft>;
  onSave: (draft: ProductDraft) => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [store, setStore] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [listId, setListId] = useState<string | null>(defaultListId);
  const [scrapeBusy, setScrapeBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [priceDeferred, setPriceDeferred] = useState(false);
  const autoScraped = useRef<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const seeded = initialUrl?.trim() || '';
    setUrl(seeded);
    setTitle('');
    setPrice('');
    setStore('');
    setImageUrl('');
    setNotes('');
    setListId(defaultListId);
    setLocalError(null);
    setPriceDeferred(false);
    autoScraped.current = null;
  }, [defaultListId, initialUrl, visible]);

  useEffect(() => {
    if (!visible) return;
    const seeded = initialUrl?.trim() || '';
    if (!seeded || autoScraped.current === seeded) return;
    autoScraped.current = seeded;
    void (async () => {
      setScrapeBusy(true);
      setLocalError(null);
      try {
        const draft = await onScrape(seeded);
        setTitle(draft.title || '');
        if (draft.currentPrice != null && String(draft.currentPrice).trim() !== '') setPrice(String(draft.currentPrice));
        if (draft.storeName) setStore(draft.storeName);
        if (draft.imageUrl) setImageUrl(draft.imageUrl);
        if (draft.notes) setNotes(draft.notes);
        setPriceDeferred(!String(draft.currentPrice ?? '').trim());
      } catch (err) {
        setLocalError(err instanceof Error ? err.message : 'Could not look up that URL');
      } finally {
        setScrapeBusy(false);
      }
    })();
  }, [initialUrl, onScrape, visible]);

  async function scrape() {
    setLocalError(null);
    setScrapeBusy(true);
    try {
      const draft = await onScrape(url);
      setTitle(draft.title || title);
      if (draft.currentPrice != null && String(draft.currentPrice).trim() !== '') setPrice(String(draft.currentPrice));
      if (draft.storeName) setStore(draft.storeName);
      if (draft.imageUrl) setImageUrl(draft.imageUrl);
      if (draft.notes) setNotes(draft.notes);
      setPriceDeferred(!String(draft.currentPrice ?? '').trim());
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not look up that URL');
    } finally {
      setScrapeBusy(false);
    }
  }

  return (
    <Sheet visible={visible} title="Add item" onClose={onClose}>
      <View style={styles.stack}>
        <Field label="Product URL" value={url} onChangeText={setUrl} placeholder="https://" autoCapitalize="none" />
        <Btn label={scrapeBusy ? 'Looking up…' : 'Look up URL'} onPress={() => void scrape()} busy={scrapeBusy} disabled={!url.trim()} variant="secondary" />
        <Field label="Name" value={title} onChangeText={setTitle} placeholder="What is it?" autoCapitalize="words" />
        <Field
          label="Price"
          value={price}
          onChangeText={(next) => {
            setPrice(next);
            if (next.trim()) setPriceDeferred(false);
          }}
          placeholder="49.00"
          keyboardType="decimal-pad"
        />
        <Field label="Store" value={store} onChangeText={setStore} placeholder="Store name" />
        <Field label="Image URL" value={imageUrl} onChangeText={setImageUrl} placeholder="Optional" autoCapitalize="none" />
        <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Size, colour, who it’s for" />
        {lists.length > 0 ? (
          <OptionTiles
            label="List"
            rows={[
              {
                key: 'none',
                label: 'No list',
                active: !listId,
                onPress: () => setListId(null),
              },
              ...lists.map((list) => ({
                key: list.id,
                label: formatListLabel(list, lists),
                active: listId === list.id,
                onPress: () => setListId(list.id),
              })),
            ]}
          />
        ) : null}
        {priceDeferred && !price.trim() ? <Text style={styles.note}>{detailNote('pending', 0)}</Text> : null}
        {localError || error ? <Text style={styles.error}>{localError ?? error}</Text> : null}
        <Btn
          label="Save item"
          onPress={() =>
            void onSave({
              title,
              sourceUrl: url,
              currentPrice: price,
              storeName: store,
              imageUrl,
              notes,
              listId,
              priceSource: url.trim() ? 'scraped' : 'manual',
            })
          }
          busy={busy}
          disabled={!title.trim()}
        />
      </View>
    </Sheet>
  );
}

export function ProductSheet({
  product,
  lists,
  membershipIds,
  currency,
  onClose,
  onSave,
  onToggleList,
  onRefresh,
  onDelete,
  onSwitchCandidate,
  busy,
  error,
}: {
  product: StashProduct | null;
  lists: StashList[];
  membershipIds: string[];
  currency: string;
  onClose: () => void;
  onSave: (draft: ProductDraft) => Promise<void>;
  onToggleList: (listId: string, on: boolean) => Promise<void>;
  onRefresh: () => Promise<void>;
  onDelete: () => Promise<void>;
  onSwitchCandidate?: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [original, setOriginal] = useState('');
  const [store, setStore] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!product) return;
    setTitle(product.title);
    setPrice(product.currentPrice != null ? String(product.currentPrice) : '');
    setOriginal(product.originalPrice != null ? String(product.originalPrice) : '');
    setStore(product.storeName ?? '');
    setNotes(product.notes ?? '');
  }, [product]);

  const candidateStore = product?.candidateStoreName?.trim() || null;
  const candidatePrice = product?.candidatePrice ?? null;
  const showCandidate = Boolean(product?.candidateSourceUrl && candidatePrice != null && onSwitchCandidate);

  return (
    <Sheet visible={Boolean(product)} title={product?.title ?? 'Item'} onClose={onClose}>
      {product ? (
        <View style={styles.stack}>
          <StashPhoto uri={product.imageUrl} size={180} />
          {product.detailStatus === 'pending' ? (
            <Text style={styles.note}>{detailNote(product.detailStatus, product.detailAttempts)}</Text>
          ) : (
            <Text style={styles.heroPrice}>{formatMoney(product.currentPrice, currency)}</Text>
          )}
          {product.isOnSale ? <Text style={styles.sale}>Was {formatMoney(product.originalPrice, currency)}</Text> : null}
          {showCandidate ? (
            <View style={styles.cheaperRow}>
              <Text style={styles.cheaperLine}>
                Cheaper at {candidateStore ?? 'another store'}: {formatMoney(candidatePrice, currency)}
              </Text>
              <Btn label="Switch" variant="secondary" onPress={() => void onSwitchCandidate?.()} busy={busy} />
            </View>
          ) : null}
          <Field label="Name" value={title} onChangeText={setTitle} />
          <Field label="Price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
          <Field label="Original price" value={original} onChangeText={setOriginal} keyboardType="decimal-pad" />
          <Field label="Store" value={store} onChangeText={setStore} />
          <Field label="Notes" value={notes} onChangeText={setNotes} />
          {lists.length > 0 ? (
            <OptionTiles
              label="Lists"
              rows={lists.map((list) => {
                const on = membershipIds.includes(list.id);
                return {
                  key: list.id,
                  label: formatListLabel(list, lists),
                  active: on,
                  onPress: () => void onToggleList(list.id, !on),
                };
              })}
            />
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Btn
            label="Save changes"
            onPress={() =>
              void onSave({
                title,
                currentPrice: price,
                originalPrice: original,
                storeName: store,
                notes,
              })
            }
            busy={busy}
          />
          {product.sourceUrl ? (
            <>
              <Btn label="Open listing" variant="secondary" onPress={() => openUrl(product.sourceUrl)} />
              <Btn label="Refresh from URL" variant="secondary" onPress={() => void onRefresh()} busy={busy} />
            </>
          ) : null}
          <Btn label="Remove item" variant="danger" onPress={() => void onDelete()} />
        </View>
      ) : null}
    </Sheet>
  );
}

function readyToScrape(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export function AddLinkSheet({
  visible,
  collections,
  defaultCollectionId,
  initialUrl,
  onClose,
  onScrape,
  onSave,
  busy,
  error,
}: {
  visible: boolean;
  collections: SavedLinkCollection[];
  defaultCollectionId: string | null;
  initialUrl?: string | null;
  onClose: () => void;
  onScrape: (url: string) => Promise<LinkDraft>;
  onSave: (draft: LinkDraft) => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [collectionId, setCollectionId] = useState<string | null>(defaultCollectionId);
  const [draft, setDraft] = useState<Partial<LinkDraft>>({});
  const [scrapedForUrl, setScrapedForUrl] = useState<string | null>(null);
  const [scrapeBusy, setScrapeBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const scrapeRef = useRef(onScrape);
  const requestId = useRef(0);
  scrapeRef.current = onScrape;

  useEffect(() => {
    if (!visible) {
      requestId.current += 1;
      return;
    }
    requestId.current += 1;
    const seeded = initialUrl?.trim() || '';
    setUrl(seeded);
    setTitle('');
    setNotes('');
    setCollectionId(defaultCollectionId);
    setDraft({});
    setScrapedForUrl(null);
    setLocalError(null);
  }, [defaultCollectionId, initialUrl, visible]);

  async function lookup(target: string): Promise<LinkDraft | null> {
    const trimmed = target.trim();
    if (!readyToScrape(trimmed)) return null;
    const id = ++requestId.current;
    setLocalError(null);
    setScrapeBusy(true);
    try {
      const next = await scrapeRef.current(trimmed);
      if (id !== requestId.current) return next;
      setDraft(next);
      setTitle((prev) => prev.trim() || next.title?.trim() || '');
      setScrapedForUrl(trimmed);
      if (!next.title && !next.imageUrl) {
        setLocalError('No title or image on that page. You can still save the link.');
      }
      return next;
    } catch (err) {
      if (id !== requestId.current) return null;
      setScrapedForUrl(trimmed);
      setLocalError(err instanceof Error ? err.message : 'Could not look up that URL');
      return null;
    } finally {
      if (id === requestId.current) setScrapeBusy(false);
    }
  }

  useEffect(() => {
    if (!visible) return;
    const trimmed = url.trim();
    if (trimmed !== scrapedForUrl) setDraft({});
    if (!readyToScrape(trimmed) || scrapedForUrl === trimmed) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) void lookup(trimmed);
    }, 650);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [scrapedForUrl, url, visible]);

  async function submit() {
    const trimmed = url.trim();
    let next = draft;
    if (scrapedForUrl !== trimmed) {
      const scraped = await lookup(trimmed);
      if (scraped) next = scraped;
    }
    await onSave({
      url: trimmed,
      title: title || next.title,
      description: next.description,
      imageUrl: next.imageUrl,
      siteName: next.siteName,
      faviconUrl: next.faviconUrl,
      linkType: next.linkType,
      notes,
      collectionId,
    });
  }

  const preview = draft.imageUrl || draft.faviconUrl || draft.title || draft.siteName || draft.description;

  return (
    <Sheet visible={visible} title="Save a link" onClose={onClose}>
      <View style={styles.stack}>
        <Field
          label="URL"
          value={url}
          onChangeText={setUrl}
          placeholder="https://"
          autoCapitalize="none"
          keyboardType="url"
        />
        <Text style={styles.meta}>Paste a link — we’ll fill in the title and image.</Text>
        <Btn
          label={scrapeBusy ? 'Looking up…' : 'Look up URL'}
          variant="secondary"
          onPress={() => void lookup(url)}
          busy={scrapeBusy}
          disabled={!url.trim()}
        />
        {preview ? (
          <View style={styles.preview}>
            <StashPhoto uri={draft.imageUrl || draft.faviconUrl} fallback="🔗" size={72} />
            <View style={styles.previewBody}>
              {draft.siteName || draft.linkType ? (
                <Text style={styles.meta} numberOfLines={1}>
                  {draft.siteName || draft.linkType}
                </Text>
              ) : null}
              {draft.description ? (
                <Text style={styles.previewDesc} numberOfLines={3}>
                  {draft.description}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
        <Field label="Title" value={title} onChangeText={setTitle} placeholder="Optional — we’ll fill this in" />
        <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Why you saved it" />
        {collections.length > 0 ? (
          <OptionTiles
            label="Collection"
            rows={[
              {
                key: 'none',
                label: 'No collection',
                active: !collectionId,
                onPress: () => setCollectionId(null),
              },
              ...collections.map((collection) => ({
                key: collection.id,
                label: collection.name,
                active: collectionId === collection.id,
                onPress: () => setCollectionId(collection.id),
              })),
            ]}
          />
        ) : null}
        {localError || error ? <Text style={styles.error}>{localError ?? error}</Text> : null}
        <Btn label="Save link" onPress={() => void submit()} busy={busy || scrapeBusy} disabled={!url.trim()} />
      </View>
    </Sheet>
  );
}

export function LinkSheet({
  link,
  collections,
  canEdit = true,
  onClose,
  onSave,
  onDelete,
  busy,
  error,
}: {
  link: SavedLink | null;
  collections: SavedLinkCollection[];
  canEdit?: boolean;
  onClose: () => void;
  onSave: (patch: { title?: string; notes?: string | null; status?: SavedLink['status']; linkType?: SavedLink['linkType']; collectionIds?: string[] }) => Promise<void>;
  onDelete: () => Promise<void>;
  busy?: boolean;
  error?: string | null;
}) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [collectionIds, setCollectionIds] = useState<string[]>([]);

  useEffect(() => {
    if (!link) return;
    setTitle(link.title);
    setNotes(link.notes ?? '');
    setCollectionIds(link.collectionIds);
  }, [link]);

  return (
    <Sheet visible={Boolean(link)} title={link?.title ?? 'Link'} onClose={onClose}>
      {link ? (
        <View style={styles.stack}>
          <StashPhoto uri={link.imageUrl || link.faviconUrl} fallback="🔗" size={180} />
          <Text style={styles.meta}>
            {link.siteName || link.url} · {linkTypeLabel(link.linkType)}
          </Text>
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Field label="Notes" value={notes} onChangeText={setNotes} />
          <OptionTiles
            label="Status"
            rows={SAVED_LINK_STATUSES.map((status) => ({
              key: status.id,
              label: status.label,
              active: link.status === status.id,
              onPress: () => void onSave({ status: status.id }),
            }))}
          />
          <OptionTiles
            label="Type"
            rows={SAVED_LINK_TYPES.map((type) => ({
              key: type.id,
              label: type.label,
              active: link.linkType === type.id,
              onPress: () => void onSave({ linkType: type.id }),
            }))}
          />
          {collections.length > 0 ? (
            <OptionTiles
              label="Collections"
              rows={collections.map((collection) => {
                const on = collectionIds.includes(collection.id);
                return {
                  key: collection.id,
                  label: collection.name,
                  active: on,
                  onPress: () => {
                    const next = on ? collectionIds.filter((id) => id !== collection.id) : [...collectionIds, collection.id];
                    setCollectionIds(next);
                    void onSave({ collectionIds: next });
                  },
                };
              })}
            />
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {canEdit ? <Btn label="Save" onPress={() => void onSave({ title, notes })} busy={busy} /> : null}
          <Btn label="Open link" variant="secondary" onPress={() => openUrl(link.url)} />
          <Btn
            label="Read archived"
            variant="secondary"
            onPress={() => {
              onClose();
              router.push({ pathname: '/lists/reader', params: { url: link.url } });
            }}
          />
          {canEdit ? <Btn label="Remove link" variant="danger" onPress={() => void onDelete()} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}

export function ConfirmRename({
  visible,
  title,
  value,
  onChange,
  onClose,
  onSave,
  onDelete,
  busy,
}: {
  visible: boolean;
  title: string;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
  onSave: () => Promise<void>;
  onDelete?: () => Promise<void>;
  busy?: boolean;
}) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <View style={styles.stack}>
        <Field label="Name" value={value} onChangeText={onChange} />
        <Btn label="Save" onPress={() => void onSave()} busy={busy} disabled={!value.trim()} />
        {onDelete ? <Btn label="Delete" variant="danger" onPress={() => void onDelete()} /> : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12, paddingBottom: space.lg },
  stackInner: { gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  collapse: { gap: 8 },
  collapseHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  collapseHeadPressed: { opacity: 0.86 },
  collapseLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  collapseRight: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 },
  collapseSummary: { color: colors.text, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  collapseChev: { color: colors.textMuted, fontSize: 14, fontWeight: '700' },
  collapseBody: { gap: 8 },
  error: { color: colors.danger, fontSize: 13, lineHeight: 18 },
  note: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  heroPrice: { color: colors.text, fontSize: 22, fontWeight: '800' },
  sale: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  cheaperRow: { gap: 8 },
  cheaperLine: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.textMuted, fontSize: 13 },
  preview: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  previewBody: { flex: 1, gap: 4, minWidth: 0 },
  previewDesc: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  emojiChip: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiChipOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  emojiChipText: { fontSize: 22 },
  themeChip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  themeChipOn: {
    borderColor: colors.text,
  },
});
