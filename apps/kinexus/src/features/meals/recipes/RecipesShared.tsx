import { type ReactNode, useEffect, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { formatCostPerServe, type Recipe } from '@kinexus/domain';

import { CreatorSearchHits } from '@/src/features/creators/CreatorSearchHits';
import { Field } from '@/src/features/household/ui';
import { OfflineBanner } from '@/src/features/meals/meals-kit';
import { RecipePhoto } from '@/src/features/meals/RecipePhoto';
import {
  defaultSortDir,
  dirChipsForSort,
  LIBRARY_FILTERS,
  MEAL_FILTERS,
  SORTS,
  type RecipeLibraryFilter,
  type RecipeMealFilter,
  type RecipeSort,
  type SortDir,
} from '@/src/features/meals/recipes/filters';
import { FilterBar, FilterDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { isLinkOnlyRecipe } from '@/src/features/meals/recipes/link-recipe';
import {
  getRecipesListScrollY,
  setRecipesListScrollY,
} from '@/src/features/meals/recipes/recipes-list-state';
import { colors, radius, space } from '@/src/features/shell/theme';

function recipeLibraryTag(recipe: Recipe) {
  if (isLinkOnlyRecipe(recipe)) return 'Link only';
  if (!recipe.householdId) return 'Catalog';
  if (recipe.replacesSource) return 'Your version';
  return 'Household';
}

export function RecipesChrome({
  desktop,
  query,
  setQuery,
  meal,
  setMeal,
  library,
  setLibrary,
  sort,
  sortDir,
  onSort,
  setSortDir,
  online,
  pendingCount,
  extra,
  totalCount,
  shownCount,
  loading,
  libraryChoices = LIBRARY_FILTERS,
  showNotForFamily = false,
  setShowNotForFamily,
  actions,
  children,
}: {
  desktop: boolean;
  query: string;
  setQuery: (v: string) => void;
  meal: RecipeMealFilter;
  setMeal: (v: RecipeMealFilter) => void;
  library: RecipeLibraryFilter;
  setLibrary: (v: RecipeLibraryFilter) => void;
  sort: RecipeSort;
  sortDir: SortDir;
  onSort: (v: RecipeSort) => void;
  setSortDir: (v: SortDir) => void;
  online: boolean;
  pendingCount: number;
  extra: string | null;
  totalCount: number;
  shownCount: number;
  loading?: boolean;
  libraryChoices?: { id: RecipeLibraryFilter; label: string }[];
  showNotForFamily?: boolean;
  setShowNotForFamily?: (v: boolean) => void;
  /** Extra controls under the filters (e.g. Select). */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { openMenu, toggleMenu, pick } = useFilterMenus();
  const mealLabel = MEAL_FILTERS.find((item) => item.id === meal)?.label ?? 'All';
  const libraryLabel = libraryChoices.find((item) => item.id === library)?.label ?? 'All';
  const sortLabel = SORTS.find((item) => item.id === sort)?.label ?? 'A–Z';
  const orderOptions = dirChipsForSort(sort);
  const orderLabel = orderOptions.find((item) => item.id === sortDir)?.label ?? orderOptions[0]?.label ?? 'Order';
  const scrollRef = useRef<ScrollView>(null);
  const restoredRef = useRef(false);
  const pendingY = useRef(getRecipesListScrollY());

  useEffect(() => {
    restoredRef.current = false;
    pendingY.current = getRecipesListScrollY();
  }, []);

  function restoreScroll(_width?: number, height?: number) {
    const y = pendingY.current;
    if (restoredRef.current || y <= 0) return;
    if (typeof height === 'number' && height > 0 && height < y) return;
    restoredRef.current = true;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ y, animated: false });
    });
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    setRecipesListScrollY(e.nativeEvent.contentOffset.y);
  }

  return (
    <ScrollView
      ref={scrollRef}
      style={[styles.root, desktop && styles.rootDesktop]}
      contentContainerStyle={[styles.content, desktop && styles.contentDesktop]}
      scrollEventThrottle={16}
      onScroll={onScroll}
      onContentSizeChange={restoreScroll}>
      <OfflineBanner online={online} pendingCount={pendingCount} extra={extra} />
      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <Field label="Search" value={query} onChangeText={setQuery} placeholder="Name or cuisine" />
        </View>
        <Text style={styles.count} numberOfLines={2}>
          {loading && totalCount === 0
            ? 'Loading…'
            : shownCount === totalCount
              ? `${totalCount.toLocaleString()} recipes`
              : `${shownCount.toLocaleString()} of ${totalCount.toLocaleString()}`}
        </Text>
      </View>
      <CreatorSearchHits query={query} />
      <FilterBar>
        <FilterDropdown<RecipeMealFilter>
          id="meal"
          label="Meal"
          value={meal}
          valueLabel={mealLabel}
          active={meal !== 'all'}
          open={openMenu === 'meal'}
          options={MEAL_FILTERS.map((item) => ({ value: item.id, label: item.label }))}
          onToggle={toggleMenu}
          onSelect={pick(setMeal)}
        />
        <FilterDropdown<RecipeLibraryFilter>
          id="library"
          label="Library"
          value={library}
          valueLabel={libraryLabel}
          active={library !== 'all'}
          open={openMenu === 'library'}
          options={libraryChoices.map((item) => ({ value: item.id, label: item.label }))}
          onToggle={toggleMenu}
          onSelect={pick(setLibrary)}
        />
        {setShowNotForFamily ? (
          <FilterDropdown<'family' | 'all'>
            id="family"
            label="Family"
            value={showNotForFamily ? 'all' : 'family'}
            valueLabel={showNotForFamily ? 'Show all' : 'Family only'}
            active={showNotForFamily}
            open={openMenu === 'family'}
            options={[
              { value: 'family', label: 'Family only' },
              { value: 'all', label: 'Show all' },
            ]}
            onToggle={toggleMenu}
            onSelect={pick((value) => setShowNotForFamily(value === 'all'))}
          />
        ) : null}
        <FilterDropdown<RecipeSort>
          id="sort"
          label="Sort"
          value={sort}
          valueLabel={sortLabel}
          active={sort !== 'alpha'}
          open={openMenu === 'sort'}
          options={SORTS.map((item) => ({ value: item.id, label: item.label }))}
          onToggle={toggleMenu}
          onSelect={pick(onSort)}
        />
        <FilterDropdown<SortDir>
          id="order"
          label="Order"
          value={sortDir}
          valueLabel={orderLabel}
          active={sortDir !== defaultSortDir(sort)}
          open={openMenu === 'order'}
          options={orderOptions.map((item) => ({ value: item.id, label: item.label }))}
          onToggle={toggleMenu}
          onSelect={pick(setSortDir)}
        />
      </FilterBar>
      {actions ? <View style={styles.actionsRow}>{actions}</View> : null}
      {children}
    </ScrollView>
  );
}

export function RecipeCard({
  recipe,
  favourite,
  onPress,
  wide,
  showFlag,
  allergenAlert,
  selected,
}: {
  recipe: Recipe;
  favourite: boolean;
  onPress: () => void;
  selected?: boolean;
  wide?: boolean;
  showFlag?: boolean;
  allergenAlert?: string | null;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      style={[styles.card, wide && styles.cardWide, selected && styles.selected]}>
      <View style={styles.cardPhoto}>
        <RecipePhoto uri={recipe.imageUrl} emoji={recipe.emoji} size="fill" radius={0} />
        {selected !== undefined ? <SelectMark on={selected} /> : null}
      </View>
      <View style={styles.cardCopy}>
        <Text style={styles.name} numberOfLines={2}>
          {recipe.name}
        </Text>
        <Text style={styles.meta}>
          {isLinkOnlyRecipe(recipe)
            ? 'Full recipe not found'
            : `${recipe.calories ?? '—'} kcal · ${recipe.protein ?? '—'}g`}
          {!isLinkOnlyRecipe(recipe) && formatCostPerServe(recipe.cost) ? ` · ${formatCostPerServe(recipe.cost)}` : ''}
          {favourite ? ' · ♥' : ''}
        </Text>
        <Text style={styles.tag}>{recipeLibraryTag(recipe)}</Text>
        {allergenAlert ? <Text style={styles.allergyAlert}>{allergenAlert}</Text> : null}
        {recipe.excludedFromAuto ? <Text style={styles.tag}>Not for family</Text> : null}
        {showFlag && recipe.removed ? <Text style={styles.tag}>Removed</Text> : null}
      </View>
    </Pressable>
  );
}

export function RecipeRow({
  recipe,
  favourite,
  onPress,
  showFlag,
  allergenAlert,
  selected,
}: {
  recipe: Recipe;
  favourite: boolean;
  onPress: () => void;
  showFlag?: boolean;
  allergenAlert?: string | null;
  selected?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      style={[styles.row, selected && styles.selected]}>
      {selected !== undefined ? <SelectMark on={selected} inline /> : null}
      <RecipePhoto uri={recipe.imageUrl} emoji={recipe.emoji} size={56} />
      <View style={{ flex: 1 }}>
        <Text style={styles.name}>
          {recipe.name}
        </Text>
        <Text style={styles.meta}>
          {isLinkOnlyRecipe(recipe)
            ? 'Full recipe not found'
            : `${recipe.calories ?? '—'} kcal · ${recipe.protein ?? '—'}g protein`}
          {!isLinkOnlyRecipe(recipe) && formatCostPerServe(recipe.cost) ? ` · ${formatCostPerServe(recipe.cost)}` : ''}
          {favourite ? ' · ♥' : ''}
          {` · ${recipeLibraryTag(recipe)}`}
          {recipe.excludedFromAuto ? ' · Not for family' : ''}
          {showFlag && recipe.removed ? ' · Removed' : ''}
        </Text>
        {allergenAlert ? <Text style={styles.allergyAlert}>{allergenAlert}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Round check shown on recipes while the list is in select mode. */
function SelectMark({ on, inline }: { on: boolean; inline?: boolean }) {
  return (
    <View style={[styles.mark, !inline && styles.markFloat, on && styles.markOn]}>
      {on ? <Text style={styles.markTick}>✓</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  actionsRow: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  selected: { borderColor: colors.accent },
  mark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markFloat: { position: 'absolute', top: 8, right: 8, borderColor: colors.text, backgroundColor: 'rgba(0,0,0,0.35)' },
  markOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  markTick: { color: colors.bg, fontSize: 13, fontWeight: '900' },
  root: { flex: 1, backgroundColor: colors.bg },
  rootDesktop: { width: '100%', maxWidth: '100%', minWidth: 0, alignSelf: 'stretch' },
  content: { padding: space.md, gap: 12, paddingBottom: 48 },
  contentDesktop: { paddingHorizontal: 48, width: '100%', alignSelf: 'stretch' },
  searchRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  searchField: { flex: 1, minWidth: 0 },
  count: { color: colors.textMuted, fontSize: 12, fontWeight: '600', paddingBottom: 10, maxWidth: 110, textAlign: 'right' },
  card: {
    width: 220,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  cardWide: { width: '100%', minWidth: 0 },
  cardPhoto: { height: 140, width: '100%' },
  cardCopy: { padding: space.sm, gap: 6 },
  row: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    minHeight: 64,
  },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  meta: { color: colors.textMuted, fontSize: 12 },
  tag: { color: colors.textDim, fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  allergyAlert: { color: colors.warning, fontSize: 12, fontWeight: '700' },
});
