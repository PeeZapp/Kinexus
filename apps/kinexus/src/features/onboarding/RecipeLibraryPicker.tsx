import type { Recipe } from '@kinexus/domain';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { RecipePhoto } from '@/src/features/meals/RecipePhoto';
import { useMealsSync } from '@/src/features/meals/use-meals-sync';
import { Btn, Field } from '@/src/features/household/ui';
import { FilterBar, FilterDropdown, FilterMultiDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { colors, radius, space } from '@/src/features/shell/theme';
import { confirmAction } from '@/src/lib/confirm';

import {
  activeFilterCount,
  EMPTY_FILTERS,
  facet,
  isHidden,
  libraryRecipes,
  matchesLibraryFilters,
  MEAL_CHOICES,
  recipeCuisines,
  recipeDiet,
  TIME_CHOICES,
  type LibraryFilters,
  type VisibilityFilter,
} from './recipe-library-filter';

const TILE_MIN = 168;
const BIG_BATCH = 25;

const VISIBILITY: { value: VisibilityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'kept', label: 'Kept' },
  { value: 'hidden', label: 'Hidden' },
];

/**
 * Whole-library picker: filter hard, select many, hide or keep them for the household.
 * Hidden = existing "Not for my family" (kept in the library, out of plans and suggestions).
 */
export function RecipeLibraryPicker({ onImport }: { onImport?: () => void } = {}) {
  const meals = useMealsSync();
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const { openMenu, toggleMenu, pick } = useFilterMenus();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [columns, setColumns] = useState(2);

  const all = useMemo(() => libraryRecipes(meals.recipes), [meals.recipes]);
  const hiddenIds = meals.hiddenRecipeIds;
  const hiddenCount = useMemo(() => all.filter((r) => isHidden(r, hiddenIds)).length, [all, hiddenIds]);
  const shown = useMemo(
    () => all.filter((r) => matchesLibraryFilters(r, filters, hiddenIds)),
    [all, filters, hiddenIds],
  );

  const facets = useMemo(
    () => ({
      cuisines: facet(all, recipeCuisines),
      dietary: facet(all, recipeDiet),
      allergens: facet(all, (r) => r.allergens),
      equipment: facet(all, (r) => r.equipment),
    }),
    [all],
  );

  const set = <K extends keyof LibraryFilters>(key: K, value: LibraryFilters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const apply = async (ids: readonly string[], hide: boolean) => {
    if (ids.length === 0) return;
    if (hide && ids.length >= BIG_BATCH) {
      const ok = await confirmAction(`Hide ${ids.length} recipes?`, 'You can bring them back from Hidden.');
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      await meals.setRecipesNotForFamily(ids, hide);
      setSelected(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update recipes');
    } finally {
      setBusy(false);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.max(2, Math.floor(e.nativeEvent.layout.width / TILE_MIN));
    if (next !== columns) setColumns(next);
  };

  const selectedIds = [...selected];
  const shownIds = shown.map((r) => r.id);
  const filterCount = activeFilterCount(filters);

  const facetOptions = (items: { value: string; count: number }[]) =>
    items.map((item) => ({ value: item.value, label: item.value, count: item.count }));

  const header = (
    <View style={styles.header}>
      <View style={styles.searchRow}>
        <View style={styles.searchField}>
          <Field
            label="Search"
            value={filters.query}
            onChangeText={(q) => set('query', q)}
            placeholder="Name or ingredient"
          />
        </View>
        <Text style={styles.total} numberOfLines={2}>
          {shown.length === all.length
            ? `${all.length.toLocaleString()} recipes`
            : `${shown.length.toLocaleString()} of ${all.length.toLocaleString()}`}
        </Text>
      </View>

      <FilterBar>
        <FilterDropdown
          id="show"
          label="Show"
          value={filters.visibility}
          valueLabel={VISIBILITY.find((v) => v.value === filters.visibility)?.label ?? 'All'}
          active={filters.visibility !== 'all'}
          open={openMenu === 'show'}
          options={VISIBILITY.map((v) => ({
            value: v.value,
            label: `${v.label} (${v.value === 'all' ? all.length : v.value === 'hidden' ? hiddenCount : all.length - hiddenCount})`,
          }))}
          onToggle={toggleMenu}
          onSelect={pick((v: VisibilityFilter) => set('visibility', v))}
        />
        <FilterMultiDropdown
          id="meal"
          label="Meal"
          values={filters.meals}
          open={openMenu === 'meal'}
          options={MEAL_CHOICES.map((m) => ({ value: m.id, label: m.label }))}
          onToggle={toggleMenu}
          onChange={(v) => set('meals', v)}
        />
        {facets.cuisines.length ? (
          <FilterMultiDropdown
            id="cuisine"
            label="Cuisine"
            values={filters.cuisines}
            open={openMenu === 'cuisine'}
            options={facetOptions(facets.cuisines)}
            onToggle={toggleMenu}
            onChange={(v) => set('cuisines', v)}
          />
        ) : null}
        <FilterMultiDropdown
          id="time"
          label="Time"
          values={filters.time}
          open={openMenu === 'time'}
          options={TIME_CHOICES.map((t) => ({ value: t.id, label: t.label }))}
          onToggle={toggleMenu}
          onChange={(v) => set('time', v)}
        />
        {facets.dietary.length ? (
          <FilterMultiDropdown
            id="diet"
            label="Diet"
            values={filters.dietary}
            open={openMenu === 'diet'}
            options={facetOptions(facets.dietary)}
            onToggle={toggleMenu}
            onChange={(v) => set('dietary', v)}
          />
        ) : null}
        {facets.allergens.length ? (
          <FilterMultiDropdown
            id="contains"
            label="Contains"
            values={filters.allergens}
            open={openMenu === 'contains'}
            options={facetOptions(facets.allergens)}
            onToggle={toggleMenu}
            onChange={(v) => set('allergens', v)}
          />
        ) : null}
        {facets.equipment.length ? (
          <FilterMultiDropdown
            id="equipment"
            label="Equipment"
            values={filters.equipment}
            open={openMenu === 'equipment'}
            options={facetOptions(facets.equipment)}
            onToggle={toggleMenu}
            onChange={(v) => set('equipment', v)}
          />
        ) : null}
      </FilterBar>

      <View style={styles.bulkRow}>
        {onImport ? <Btn label="Import from another app" variant="ghost" compact onPress={onImport} /> : null}
        {filterCount > 0 ? (
          <Btn
            label="Clear filters"
            variant="ghost"
            compact
            onPress={() => setFilters((prev) => ({ ...EMPTY_FILTERS, visibility: prev.visibility }))}
          />
        ) : null}
        <View style={styles.flex} />
        <Btn label={`Keep all ${shown.length}`} variant="ghost" compact disabled={busy || !shown.length} onPress={() => void apply(shownIds, false)} />
        <Btn label={`Hide all ${shown.length}`} variant="secondary" compact disabled={busy || !shown.length} onPress={() => void apply(shownIds, true)} />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );

  return (
    <View style={styles.root} onLayout={onLayout}>
      <FlatList
        key={columns}
        data={shown}
        numColumns={columns}
        keyExtractor={(r) => r.id}
        ListHeaderComponent={header}
        ListHeaderComponentStyle={styles.headerCell}
        ListEmptyComponent={
          <Text style={styles.empty}>{meals.isLoading ? 'Loading recipes…' : 'No recipes match'}</Text>
        }
        columnWrapperStyle={styles.colWrap}
        contentContainerStyle={styles.list}
        initialNumToRender={24}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <Tile recipe={item} hidden={isHidden(item, hiddenIds)} selected={selected.has(item.id)} onPress={toggleSelect} />
        )}
      />
      {selected.size > 0 ? (
        <View style={styles.selectionBar}>
          <Text style={styles.selCount}>{selected.size} selected</Text>
          <Btn label="Clear" variant="ghost" compact onPress={() => setSelected(new Set())} />
          <Btn label="Keep" variant="secondary" compact disabled={busy} onPress={() => void apply(selectedIds, false)} />
          <Btn label="Hide" compact busy={busy} onPress={() => void apply(selectedIds, true)} />
        </View>
      ) : null}
    </View>
  );
}

const Tile = memo(function Tile({
  recipe,
  hidden,
  selected,
  onPress,
}: {
  recipe: Recipe;
  hidden: boolean;
  selected: boolean;
  onPress: (id: string) => void;
}) {
  const meta = [recipeCuisines(recipe)[0], recipe.cookTime ? `${recipe.cookTime} min` : null].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={() => onPress(recipe.id)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={recipe.name}
      style={({ pressed }) => [styles.tile, selected && styles.tileSelected, pressed && styles.pressed]}>
      <View style={[styles.photo, hidden && styles.dim]}>
        <RecipePhoto uri={recipe.imageUrl} emoji={recipe.emoji} size="fill" radius={0} />
      </View>
      {hidden ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Hidden</Text>
        </View>
      ) : null}
      <View style={[styles.check, selected && styles.checkOn]}>{selected ? <Text style={styles.checkMark}>✓</Text> : null}</View>
      <View style={styles.tileCopy}>
        <Text style={[styles.name, hidden && styles.nameHidden]} numberOfLines={2}>
          {recipe.name}
        </Text>
        {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  list: { padding: space.md, paddingBottom: 96, gap: space.sm },
  colWrap: { gap: space.sm },
  header: { gap: space.sm, marginBottom: space.xs, zIndex: 10 },
  headerCell: { zIndex: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  searchField: { flex: 1, minWidth: 0 },
  total: { color: colors.textMuted, fontSize: 12, fontWeight: '600', paddingBottom: 10, maxWidth: 110, textAlign: 'right' },
  flex: { flex: 1 },
  bulkRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  error: { color: colors.danger, fontSize: 13 },
  empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: space.xl },
  tile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.bgCard,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  tileSelected: { borderColor: colors.accent },
  photo: { height: 104, width: '100%' },
  dim: { opacity: 0.35 },
  badge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: colors.dangerBg,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: colors.danger, fontSize: 11, fontWeight: '700' },
  check: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.text,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { color: colors.bg, fontSize: 13, fontWeight: '900' },
  tileCopy: { padding: space.xs, gap: 2 },
  name: { color: colors.text, fontSize: 13, fontWeight: '700' },
  nameHidden: { color: colors.textDim },
  meta: { color: colors.textDim, fontSize: 11 },
  selectionBar: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    borderRadius: radius.lg,
    padding: space.xs,
    paddingLeft: space.sm,
  },
  selCount: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.75 },
});
