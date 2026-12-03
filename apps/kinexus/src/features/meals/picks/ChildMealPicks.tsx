import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MEAL_SLOTS, type HouseholdPerson, type MealSlotKey, type Recipe } from '@kinexus/domain';

import { ErrorText, Field } from '@/src/features/household/ui';
import { MealsWeekProvider } from '@/src/features/meals/MealsWeekContext';
import { Chip } from '@/src/features/meals/meals-kit';
import { RecipePhoto } from '@/src/features/meals/RecipePhoto';
import { useMealsSync } from '@/src/features/meals/use-meals-sync';
import { FilterBar, FilterDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { colors } from '@/src/features/shell/theme';

/** Recipes a child may choose from when an adult hands them a meal slot. Lives on the child's Settings card. */
export function ChildMealPicks({ person, onBack }: { person: HouseholdPerson; onBack: () => void }) {
  return (
    <MealsWeekProvider>
      <ChildMealPicksBody person={person} onBack={onBack} />
    </MealsWeekProvider>
  );
}

function ChildMealPicksBody({ person, onBack }: { person: HouseholdPerson; onBack: () => void }) {
  const meals = useMealsSync();
  const [slotKey, setSlotKey] = useState<MealSlotKey>('dinner');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { openMenu, toggleMenu, pick } = useFilterMenus();

  const approved = useMemo(() => {
    const set = new Set<string>();
    for (const row of meals.slotApprovals) {
      if (row.personId === person.id && row.slotKey === slotKey) set.add(row.recipeId);
    }
    return set;
  }, [meals.slotApprovals, person.id, slotKey]);

  const pool = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = meals.recipes.filter(
      (recipe) => !recipe.removed && !recipe.isComponent && !(recipe.recipeClass && !(recipe.mealSlots ?? []).length),
    );
    const filtered = q
      ? list.filter(
          (recipe) =>
            recipe.name.toLowerCase().includes(q) || (recipe.cuisine ?? '').toLowerCase().includes(q),
        )
      : list;
    return [...filtered]
      .sort((a, b) => {
        const aOn = approved.has(a.id) ? 0 : 1;
        const bOn = approved.has(b.id) ? 0 : 1;
        if (aOn !== bOn) return aOn - bOn;
        return a.name.localeCompare(b.name);
      })
      .slice(0, q ? 80 : 60);
  }, [approved, meals.recipes, query]);

  async function toggle(recipe: Recipe) {
    setError(null);
    try {
      await meals.setSlotApproval(person.id, slotKey, recipe.id, !approved.has(recipe.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update meal picks');
    }
  }

  const slotLabel = MEAL_SLOTS.find((slot) => slot.key === slotKey)?.label ?? slotKey;

  return (
    <View style={styles.stack}>
      <Pressable onPress={onBack} accessibilityRole="button" style={styles.back}>
        <Text style={styles.backText}>‹ Back to {person.name}</Text>
      </Pressable>
      <Text style={styles.lede}>
        When you hand {person.name} a meal slot, they choose from these recipes. Each meal has its own list.
      </Text>
      <ErrorText message={error ?? meals.error} />
      <FilterBar>
        <FilterDropdown<MealSlotKey>
          id="meal"
          label="Meal"
          value={slotKey}
          valueLabel={slotLabel}
          active={slotKey !== 'dinner'}
          open={openMenu === 'meal'}
          options={MEAL_SLOTS.map((slot) => ({ value: slot.key, label: slot.label }))}
          onToggle={toggleMenu}
          onSelect={pick(setSlotKey)}
        />
      </FilterBar>
      <Text style={styles.meta}>
        {approved.size} approved · {slotLabel}
      </Text>
      <Field label="Search library" value={query} onChangeText={setQuery} placeholder="Name or cuisine" />
      {pool.map((recipe) => {
        const on = approved.has(recipe.id);
        return (
          <Pressable key={recipe.id} onPress={() => void toggle(recipe)} style={styles.row}>
            <RecipePhoto uri={recipe.imageUrl} emoji={recipe.emoji} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{recipe.name}</Text>
              <Text style={styles.rowMeta}>
                {recipe.calories ?? '—'} kcal · {recipe.protein ?? '—'}g
              </Text>
            </View>
            <Chip label={on ? 'Approved' : 'Add'} active={on} onPress={() => void toggle(recipe)} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  back: { alignSelf: 'flex-start', paddingVertical: 4 },
  backText: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  lede: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  meta: { color: colors.textDim, fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  rowMeta: { color: colors.textDim, fontSize: 12, marginTop: 2 },
});
