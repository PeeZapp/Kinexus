import { useEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import {
  canCreateLists,
  canEditList,
  childLists,
  completeChecklistItem,
  filterChecklistItems,
  isTopLevelList,
  itemsForList,
  listShareLabel,
  listsOfKind,
  normalizeListEmoji,
  normalizeListTheme,
  splitCheckedItems,
  todayChecklistItems,
  todayIso,
  type StashList,
  type StashListItem,
} from '@kinexus/domain';

import { paramString } from '@/src/features/alerts/alert-href';
import { ErrorText } from '@/src/features/household/ui';
import { ChecklistsDesktop } from './ChecklistsDesktop';
import { ChecklistsMobile } from './ChecklistsMobile';
import type { ChecklistListCardModel } from './ChecklistShared';
import { AddListSheet, ChecklistItemSheet, ListSettingsSheet } from '@/src/features/stash/sheets';
import { useStashSync, actionErrorMessage, type ChecklistItemDraft, type ListIdentityDraft, type ListShareDraft } from '@/src/features/stash/use-stash-sync';
import { LoadingState } from '@/src/features/shell/states';
import { ListExportSheet } from '@/src/features/lists/ListExportSheet';
import { ListImportWizard } from '@/src/features/lists/ListImportWizard';
import {
  checklistDedupe,
  checklistExportInput,
  type ListImportWriters,
} from '@/src/features/lists/list-io-adapters';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';

const FAMILY_SHARE: ListShareDraft = { visibility: 'household', personIds: [] };
const DEFAULT_IDENTITY: ListIdentityDraft = { emoji: normalizeListEmoji(null), theme: normalizeListTheme(null) };

function toListCard(
  list: StashList,
  lists: readonly StashList[],
  items: readonly StashListItem[],
  today: string,
  shareLabel: string,
): ChecklistListCardModel {
  const listItems = itemsForList(list.id, items);
  const open = listItems.filter((item) => !item.isChecked);
  const dueToday = todayChecklistItems(listItems, today).filter((item) => !item.isChecked);
  return {
    id: list.id,
    name: list.name,
    emoji: normalizeListEmoji(list.emoji),
    theme: normalizeListTheme(list.theme),
    openCount: open.length,
    dueTodayCount: dueToday.length,
    subListCount: childLists(lists, list.id).length,
    shareLabel,
    isPrivate: list.visibility === 'private',
  };
}

export function ChecklistsScreen() {
  const { mode, previewSurface } = useExperienceMode();
  const { width } = useWindowDimensions();
  const tablet =
    previewSurface === 'tablet' || (previewSurface === 'desktop' && width > 0 && width <= 1400);
  const { user } = useAuth();
  const { people, role } = useHousehold();
  const stash = useStashSync();
  const router = useRouter();
  const deepListId = paramString(useLocalSearchParams<{ listId?: string | string[] }>().listId);
  const personId = people.find((person) => person.userId === user?.id)?.id ?? null;
  const access = { role, userId: user?.id ?? null, personId };
  const canCreate = canCreateLists(role);
  const [query, setQuery] = useState('');
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [personFilter, setPersonFilter] = useState<string | null>(null);
  const [quickAdd, setQuickAdd] = useState('');
  const [addList, setAddList] = useState(false);
  const [addItem, setAddItem] = useState(false);
  const [chooseList, setChooseList] = useState(false);
  const [itemId, setItemId] = useState<string | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [share, setShare] = useState<ListShareDraft>(FAMILY_SHARE);
  const [identity, setIdentity] = useState<ListIdentityDraft>(DEFAULT_IDENTITY);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const lists = useMemo(() => listsOfKind(stash.lists, 'checklist'), [stash.lists]);
  const today = todayIso();
  const peopleNames = useMemo(() => new Map(people.map((person) => [person.id, person.name])), [people]);
  const listNames = useMemo(() => new Map(lists.map((list) => [list.id, list.name])), [lists]);
  const shareLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const list of lists) map.set(list.id, listShareLabel(list, people));
    return map;
  }, [lists, people]);

  const selectedList = lists.find((list) => list.id === selectedListId) ?? null;
  const parentList = selectedList?.parentListId
    ? lists.find((list) => list.id === selectedList.parentListId) ?? null
    : null;

  const listCards = useMemo(
    () =>
      lists
        .filter(isTopLevelList)
        .filter((list) => list.name.trim().toLowerCase() !== 'daily')
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((list) => toListCard(list, lists, stash.items, today, shareLabels.get(list.id) ?? 'Family')),
    [lists, shareLabels, stash.items, today],
  );

  const subListCards = useMemo(() => {
    if (!selectedListId) return [];
    return childLists(lists, selectedListId)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((list) => toListCard(list, lists, stash.items, today, shareLabels.get(list.id) ?? 'Family'));
  }, [lists, selectedListId, shareLabels, stash.items, today]);

  const selectedItems = useMemo(() => {
    if (!selectedListId) return [];
    return filterChecklistItems(itemsForList(selectedListId, stash.items), {
      search: query,
      category: categoryFilter,
      assignedPersonId: personFilter,
    });
  }, [categoryFilter, personFilter, query, selectedListId, stash.items]);
  const { active, checked } = useMemo(() => splitCheckedItems(selectedItems, today), [selectedItems, today]);

  const categoriesInUse = useMemo(() => {
    if (!selectedListId) return [];
    const ids = new Set<string>();
    for (const row of itemsForList(selectedListId, stash.items)) {
      if (row.category) ids.add(row.category);
    }
    return [...ids];
  }, [selectedListId, stash.items]);

  const assigneesInUse = useMemo(() => {
    if (!selectedListId) return [];
    const ids = new Set<string>();
    for (const row of itemsForList(selectedListId, stash.items)) {
      if (row.assignedPersonId) ids.add(row.assignedPersonId);
    }
    return [...ids];
  }, [selectedListId, stash.items]);

  const item = stash.items.find((row) => row.id === itemId) ?? null;

  function openList(id: string) {
    setSelectedListId(id);
    setQuery('');
    setCategoryFilter(null);
    setPersonFilter(null);
    setQuickAdd('');
  }

  // Deep link (e.g. from an alert): /lists?listId=… opens that list.
  const deepHandled = useRef<string | null>(null);
  useEffect(() => {
    if (!deepListId || deepHandled.current === deepListId) return;
    const hit = lists.some((list) => list.id === deepListId);
    // Wait for real data: queries are disabled (not "loading") until the household is ready.
    if (!hit && !stash.settled) return;
    deepHandled.current = deepListId;
    if (hit) openList(deepListId);
    // setParams keeps this screen mounted; replace() would remount it and drop the opened list.
    router.setParams({ listId: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- openList only resets local state
  }, [deepListId, lists, router, stash.settled]);

  function goBack() {
    setQuery('');
    setCategoryFilter(null);
    setPersonFilter(null);
    setQuickAdd('');
    if (selectedList?.parentListId) {
      setSelectedListId(selectedList.parentListId);
      return;
    }
    setSelectedListId(null);
  }

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setActionError(null);
    setBusy(true);
    try {
      await fn();
      return true;
    } catch (err) {
      setActionError(actionErrorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const itemTargetLists = useMemo(() => {
    const nextAccess = { role, userId: user?.id ?? null, personId };
    return lists
      .filter((list) => list.name.trim().toLowerCase() !== 'daily')
      .filter((list) => canEditList(list, nextAccess))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [lists, personId, role, user?.id]);

  async function saveItem(draft: ChecklistItemDraft, listId?: string) {
    if (item) return run(() => stash.updateItem(item.id, draft));
    const targetListId = listId ?? selectedListId;
    if (!targetListId) return false;
    return run(() => stash.createItem(targetListId, draft));
  }

  const layoutProps = {
    desktop: mode === 'desktop',
    tablet,
    query,
    setQuery,
    listCards,
    subListCards,
    selectedListId,
    onOpenList: openList,
    onBack: goBack,
    today,
    onPushToday: (row: StashListItem) => {
      void run(() => stash.updateItem(row.id, { dueOn: today }));
    },
    onRenameList: (id: string) => {
      const list = lists.find((row) => row.id === id);
      if (!list || !canEditList(list, access)) return;
      setRenameId(id);
      setRenameValue(list.name);
      setShare({
        visibility: list.visibility,
        personIds: list.personIds,
      });
      setIdentity({
        emoji: normalizeListEmoji(list.emoji),
        theme: normalizeListTheme(list.theme),
      });
    },
    canManageList: (id: string) => {
      const list = lists.find((row) => row.id === id);
      return list ? canEditList(list, access) : false;
    },
    peopleNames,
    listNames,
    selectedListName: selectedList
      ? `${normalizeListEmoji(selectedList.emoji)} ${selectedList.name}`
      : 'Lists',
    selectedShareLabel: selectedList ? listShareLabel(selectedList, people) : 'Family',
    parentListName: parentList ? `${normalizeListEmoji(parentList.emoji)} ${parentList.name}` : null,
    active,
    checked,
    emptyLists: canCreate
      ? 'Create a list, choose who can see it, then add items with a due date, repeat, and who it is for.'
      : 'No lists shared with you yet.',
    emptyItems: canCreate ? 'Add an item, or use quick add above.' : 'Nothing on this list yet.',
    quickAdd,
    setQuickAdd,
    onQuickAdd: () => {
      const title = quickAdd.trim();
      if (!title || !selectedListId) return;
      void run(async () => {
        await stash.createItem(selectedListId, { title });
        setQuickAdd('');
      });
    },
    onClearListChecked:
      checked.length > 0
        ? () => {
            void run(async () => {
              for (const row of checked) {
                await stash.deleteItem(row.id);
              }
            });
          }
        : undefined,
    categoryFilter,
    setCategoryFilter,
    categoriesInUse,
    personFilter,
    setPersonFilter,
    assigneesInUse,
    onAddList: canCreate ? () => setAddList(true) : undefined,
    onAddItemAnywhere:
      canCreate || itemTargetLists.length > 0
        ? () => {
            setItemId(null);
            setChooseList(true);
            setAddItem(true);
          }
        : undefined,
    onAddItem: selectedListId
      ? () => {
          setItemId(null);
          setChooseList(false);
          setAddItem(true);
        }
      : undefined,
    onToggleItem: (row: StashListItem) => {
      const patch = completeChecklistItem(row, today);
      void run(() => stash.updateItem(row.id, patch));
    },
    onOpenItem: (row: StashListItem) => setItemId(row.id),
    onImport: canCreate ? () => setImportOpen(true) : undefined,
    onExport: selectedListId ? () => setExportOpen(true) : undefined,
    online: stash.online,
  };

  if (stash.loading && lists.length === 0 && stash.items.length === 0) {
    return <LoadingState label="Loading lists" />;
  }

  return (
    <View style={{ flex: 1 }}>
      <ErrorText message={actionError ?? stash.error} />
      {mode === 'desktop' ? <ChecklistsDesktop {...layoutProps} /> : <ChecklistsMobile {...layoutProps} />}
      <AddListSheet
        visible={addList}
        title="New list"
        placeholder="Groceries, packing, chores…"
        people={people}
        showShare
        defaultShare={FAMILY_SHARE}
        busy={busy}
        error={actionError}
        onClose={() => setAddList(false)}
        onSave={async (name, nextShare, nextIdentity) => {
          setActionError(null);
          setBusy(true);
          try {
            const id = await stash.createList(name, nextShare, {
              kind: 'checklist',
              emoji: nextIdentity.emoji,
              theme: nextIdentity.theme,
            });
            setSelectedListId(id);
            setAddList(false);
          } catch (err) {
            setActionError(actionErrorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      />
      <ChecklistItemSheet
        visible={addItem || Boolean(item)}
        item={addItem ? null : item}
        people={people}
        chooseList={chooseList && !item}
        lists={chooseList ? itemTargetLists : undefined}
        busy={busy}
        error={actionError}
        onClose={() => {
          setAddItem(false);
          setItemId(null);
          setChooseList(false);
        }}
        onSave={async (draft, listId) => {
          if (await saveItem(draft, listId)) {
            setAddItem(false);
            setItemId(null);
            setChooseList(false);
          }
        }}
        onDelete={
          item
            ? async () => {
                if (await run(() => stash.deleteItem(item.id))) setItemId(null);
              }
            : undefined
        }
      />
      <ListSettingsSheet
        visible={Boolean(renameId)}
        name={renameValue}
        onNameChange={setRenameValue}
        share={share}
        onShareChange={setShare}
        identity={identity}
        onIdentityChange={setIdentity}
        people={people}
        busy={busy}
        error={actionError}
        onClose={() => setRenameId(null)}
        onSave={async () => {
          if (!renameId) return;
          if (await run(() => stash.renameList(renameId, renameValue, share, identity))) setRenameId(null);
        }}
        onDelete={async () => {
          if (!renameId) return;
          if (await run(() => stash.deleteList(renameId))) {
            if (selectedListId === renameId) setSelectedListId(null);
            setRenameId(null);
          }
        }}
      />
      <ListExportSheet
        visible={exportOpen}
        input={
          selectedList
            ? checklistExportInput(selectedList.name, selectedList.id, [...active, ...checked])
            : null
        }
        onClose={() => setExportOpen(false)}
      />
      <ListImportWizard
        visible={importOpen}
        kind="checklist"
        existingLists={lists.map((list) => ({ id: list.id, name: list.name }))}
        existingItems={checklistDedupe(stash.items)}
        writers={
          {
            ensureTargetList: async (target) => {
              if (target.mode === 'existing') return target.listId;
              return stash.createList(target.name, { visibility: 'private', personIds: [] }, { kind: 'checklist' });
            },
            writeRow: async (listId, row) => {
              if (!listId) return;
              await stash.createItem(listId, { title: row.title, notes: row.notes });
            },
          } satisfies ListImportWriters
        }
        onClose={() => setImportOpen(false)}
      />
    </View>
  );
}
