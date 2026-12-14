import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';

import {
  approvedRecipeIdsForLibraryFilter,
  householdAllergenAlertLabel,
  recipeForHouseholdView,
  type Recipe,
} from '@kinexus/domain';

import { useHouseholdFoodPrefs } from '@/src/features/meals/food/food-prefs';
import { RecipesDesktop } from '@/src/features/meals/recipes/RecipesDesktop';
import { RecipesMobile } from '@/src/features/meals/recipes/RecipesMobile';
import {
  matchesFilter,
  sortRecipes,
  defaultSortDir,
  EDITOR_LIBRARY_FILTERS,
  LIBRARY_FILTERS,
  type RecipeLibraryFilter,
  type RecipeMealFilter,
  type RecipeSort,
  type SortDir,
} from '@/src/features/meals/recipes/filters';
import {
  getRecipesListUiState,
  setRecipesListUiState,
} from '@/src/features/meals/recipes/recipes-list-state';
import { isRestrictedPicker, linkedPersonForUser } from '@/src/features/meals/picker-access';
import { recipeHref } from '@/src/features/meals/recipe-href';
import { useMealsSync } from '@/src/features/meals/use-meals-sync';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useAuth } from '@/src/lib/auth';
import { confirmAction } from '@/src/lib/confirm';
import { Btn } from '@/src/features/household/ui';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';

function allowlistKey(meal: RecipeMealFilter): 'all' | 'snack' | 'breakfast' | 'lunch' | 'dinner' | 'dessert' {
  if (meal === 'breakfast' || meal === 'lunch' || meal === 'dinner' || meal === 'dessert' || meal === 'snack') {
    return meal;
  }
  return 'all';
}

export function RecipesScreen() {
  const { mode } = useExperienceMode();
  const router = useRouter();
  const meals = useMealsSync();
  const { user } = useAuth();
  const { people, role, activeHousehold } = useHousehold();
  const foodPrefsQuery = useHouseholdFoodPrefs(activeHousehold?.id);
  const householdAllergies = foodPrefsQuery.data?.allergies ?? [];
  const saved = getRecipesListUiState();
  const [query, setQuery] = useState(saved.query);
  const [meal, setMeal] = useState<RecipeMealFilter>(saved.meal);
  const [library, setLibrary] = useState<RecipeLibraryFilter>(saved.library);
  const [showNotForFamily, setShowNotForFamily] = useState(saved.showNotForFamily);
  const [sort, setSort] = useState<RecipeSort>(saved.sort);
  const [sortDir, setSortDir] = useState<SortDir>(saved.sortDir);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const userId = user && !user.isDevBypass ? user.id : null;
  const restricted = isRestrictedPicker({ role, people, userId });
  const linked = linkedPersonForUser(people, userId);
  const allowedIds = useMemo(() => {
    if (!restricted || !linked) return null;
    const raw = approvedRecipeIdsForLibraryFilter(meals.slotApprovals, linked.id, allowlistKey(meal));
    const resolved = new Set<string>();
    for (const id of raw) {
      resolved.add(id);
      const visible = recipeForHouseholdView(meals.recipes, id);
      if (visible) resolved.add(visible.id);
    }
    return resolved;
  }, [linked, meal, meals.recipes, meals.slotApprovals, restricted]);

  useEffect(() => {
    setRecipesListUiState({ query, meal, library, showNotForFamily, sort, sortDir });
  }, [query, meal, library, showNotForFamily, sort, sortDir]);

  const recipes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = meals.recipes.filter((recipe) => {
      if (allowedIds && !allowedIds.has(recipe.id)) return false;
      if (!matchesFilter(recipe, meal, library, meals.favouriteIds, showNotForFamily)) return false;
      if (!q) return true;
      return recipe.name.toLowerCase().includes(q) || (recipe.cuisine ?? '').toLowerCase().includes(q);
    });
    return sortRecipes(filtered, sort, sortDir);
  }, [allowedIds, library, meal, meals.favouriteIds, meals.recipes, query, showNotForFamily, sort, sortDir]);

  const onSort = (next: RecipeSort) => {
    if (next === sort) return;
    setSort(next);
    setSortDir(defaultSortDir(next));
  };

  const libraryChoices = restricted
    ? LIBRARY_FILTERS.filter((item) => item.id === 'all' || item.id === 'favourites')
    : meals.isCatalogEditor
      ? [...LIBRARY_FILTERS, ...EDITOR_LIBRARY_FILTERS]
      : LIBRARY_FILTERS;

  const totalCount = restricted
    ? meals.recipes.filter((r) => allowedIds?.has(r.id) && !r.removed && !r.excludedFromAuto).length
    : library === 'removed'
      ? meals.recipes.filter((r) => r.removed).length
      : meals.recipes.filter((r) => !r.removed && (showNotForFamily || !r.excludedFromAuto)).length;

  const idleBrowse = query.trim() === '' && meal === 'all';
  const showEmptyImport =
    !restricted &&
    !meals.isLoading &&
    recipes.length === 0 &&
    idleBrowse &&
    (library === 'household' || library === 'imported' || (library === 'all' && totalCount === 0));

  // Bulk hide/keep is household-wide: not for restricted pickers (children with picks).
  const canSelect = !restricted && meals.online;

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function exitSelect() {
    setSelecting(false);
    setSelected(new Set());
    setBulkError(null);
  }

  async function applyBulk(hide: boolean) {
    const ids = [...selected];
    if (!ids.length) return;
    if (hide && ids.length >= 25) {
      const ok = await confirmAction(`Hide ${ids.length} recipes?`, 'Bring them back with Family → Show all.');
      if (!ok) return;
    }
    setBulkBusy(true);
    setBulkError(null);
    try {
      await meals.setRecipesNotForFamily(ids, hide);
      setSelected(new Set());
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Could not update recipes');
    } finally {
      setBulkBusy(false);
    }
  }

  const props = {
    query,
    setQuery,
    meal,
    setMeal,
    library,
    setLibrary,
    libraryChoices,
    sort,
    sortDir,
    onSort,
    setSortDir,
    online: meals.online,
    pendingCount: meals.pendingCount,
    extra: meals.importBlockedReason,
    recipes,
    totalCount,
    loading: meals.isLoading,
    favouriteIds: meals.favouriteIds,
    showNotForFamily,
    setShowNotForFamily: restricted ? undefined : setShowNotForFamily,
    showFlag: meals.isCatalogEditor && !restricted,
    emptyTitle: showEmptyImport
      ? library === 'imported'
        ? 'No imported recipes yet'
        : 'No household recipes yet'
      : 'No recipes match',
    emptyBody: restricted
      ? 'Only recipes approved for you are listed. Lunch and dinner are separate lists — ask an adult to add more on your card in Settings → People.'
      : showEmptyImport
        ? ''
        : 'Try another filter or search.',
    onImport: showEmptyImport
      ? () => {
          router.push('/meals/recipes/import' as Href);
        }
      : undefined,
    allergenAlertFor: (recipe: Recipe) => householdAllergenAlertLabel(recipe, householdAllergies),
    onOpen: selecting ? toggleSelected : (id: string) => router.push(recipeHref(id)),
    selectedIds: selecting ? selected : null,
    actions: canSelect ? (
      <Btn
        label={selecting ? 'Done' : 'Select'}
        variant={selecting ? 'secondary' : 'ghost'}
        compact
        onPress={() => (selecting ? exitSelect() : setSelecting(true))}
      />
    ) : null,
  };

  return (
    <View style={styles.root}>
      {mode === 'desktop' ? <RecipesDesktop {...props} /> : <RecipesMobile {...props} />}
      {selecting ? (
        <View style={styles.bar}>
          <View style={styles.barCopy}>
            <Text style={styles.barCount}>{selected.size} selected</Text>
            {bulkError ? <Text style={styles.barError} numberOfLines={1}>{bulkError}</Text> : null}
          </View>
          <Btn
            label={`All ${recipes.length}`}
            variant="ghost"
            compact
            onPress={() => setSelected(new Set(recipes.map((r) => r.id)))}
          />
          <Btn label="Keep" variant="secondary" compact disabled={!selected.size || bulkBusy} onPress={() => void applyBulk(false)} />
          <Btn label="Hide" compact disabled={!selected.size} busy={bulkBusy} onPress={() => void applyBulk(true)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    borderRadius: radius.lg,
    padding: space.xs,
    paddingLeft: space.sm,
    maxWidth: 640,
    alignSelf: 'center',
  },
  barCopy: { flex: 1, minWidth: 0 },
  barCount: { color: colors.text, fontSize: 14, fontWeight: '700' },
  barError: { color: colors.danger, fontSize: 12 },
});
