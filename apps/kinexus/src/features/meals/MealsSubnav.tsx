import type { Href } from 'expo-router';
import { useLocalSearchParams, usePathname } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { mondayWeekStart } from '@kinexus/domain';

import { useMealsWeek } from '@/src/features/meals/MealsWeekContext';
import { isMealsRecipeDetailPath, useRecipeChrome } from '@/src/features/meals/RecipeChromeContext';
import { canManageMealPlan } from '@/src/features/meals/picker-access';
import { WeekSwitcher } from '@/src/features/meals/plan/PlanShared';
import { SubnavTabs } from '@/src/features/shell/SubnavTabs';
import { colors, radius } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';
import { useBackLink } from '@/src/lib/navigation';

const TABS = [
  { href: '/meals' as Href, label: 'Plan', match: (p: string) => p === '/meals' },
  {
    href: '/meals/generate' as Href,
    label: 'Generate',
    match: (p: string) => p.startsWith('/meals/generate'),
    managersOnly: true,
  },
  { href: '/meals/shopping' as Href, label: 'Shopping', match: (p: string) => p.startsWith('/meals/shopping') },
  { href: '/meals/pantry' as Href, label: 'Pantry', match: (p: string) => p.startsWith('/meals/pantry') },
  {
    href: '/meals/food' as Href,
    label: 'Setup',
    match: (p: string) => p.startsWith('/meals/food'),
    managersOnly: true,
  },
  {
    href: '/meals/recipes' as Href,
    label: 'Recipes',
    match: (p: string) => p.startsWith('/meals/recipes') && !p.startsWith('/meals/recipes/import'),
  },
  {
    href: '/meals/recipes/import' as Href,
    label: 'Import',
    match: (p: string) => p.startsWith('/meals/recipes/import'),
  },
];

export function MealsSubnav() {
  const pathname = usePathname();
  const { role } = useHousehold();
  const manage = canManageMealPlan(role);
  const { weekStart, setWeek, shiftWeek } = useMealsWeek();
  const showWeek =
    pathname === '/meals' ||
    pathname.startsWith('/meals/generate') ||
    pathname.startsWith('/meals/shopping');
  const showRecipeChrome = isMealsRecipeDetailPath(pathname);

  return (
    <SubnavTabs
      title="Meals"
      tabs={TABS.filter((tab) => manage || !tab.managersOnly)}
      accessory={
        showRecipeChrome ? (
          <RecipeDetailAccessory />
        ) : showWeek ? (
          <WeekSwitcher
            compact
            weekStart={weekStart}
            onPrev={() => shiftWeek(-1)}
            onNext={() => shiftWeek(1)}
            onJumpCurrent={() => setWeek(mondayWeekStart())}
          />
        ) : null
      }
    />
  );
}

function RecipeDetailAccessory() {
  const { from } = useLocalSearchParams<{ from?: string | string[] }>();
  const fromShopping = (Array.isArray(from) ? from[0] : from) === 'shopping';
  const back = useBackLink(
    (fromShopping ? '/meals/shopping' : '/meals/recipes') as Href,
    fromShopping ? 'Shopping' : 'Recipes',
  );
  const { cookMode, toggleCookMode, actions } = useRecipeChrome();

  return (
    <View style={styles.recipeChrome}>
      <Pressable
        onPress={back.onPress}
        accessibilityRole="button"
        accessibilityLabel={`Back to ${back.label}`}
        hitSlop={6}
        style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}>
        <Text style={styles.backChevron}>←</Text>
        <Text style={styles.backLabel} numberOfLines={1}>
          {back.label}
        </Text>
      </Pressable>
      {actions ? (
        <Pressable
          onPress={actions.onToggleFavourite}
          disabled={actions.favouriteDisabled}
          accessibilityRole="button"
          accessibilityState={{ selected: actions.favourite, disabled: Boolean(actions.favouriteDisabled) }}
          accessibilityLabel={actions.favourite ? 'Remove favourite' : 'Add favourite'}
          hitSlop={6}
          style={({ pressed }) => [
            styles.iconBtn,
            actions.favourite && styles.iconBtnOn,
            actions.favouriteDisabled && styles.iconBtnDisabled,
            pressed && !actions.favouriteDisabled && styles.pressed,
          ]}>
          <Text style={[styles.iconGlyph, actions.favourite && styles.iconGlyphOn]}>
            {actions.favourite ? '★' : '☆'}
          </Text>
        </Pressable>
      ) : null}
      {actions ? (
        <Pressable
          onPress={actions.onPrint}
          disabled={actions.printing}
          accessibilityRole="button"
          accessibilityState={{ busy: Boolean(actions.printing), disabled: Boolean(actions.printing) }}
          accessibilityLabel={actions.printing ? 'Preparing print' : 'Print recipe'}
          hitSlop={6}
          style={({ pressed }) => [
            styles.iconBtn,
            actions.printing && styles.iconBtnDisabled,
            pressed && !actions.printing && styles.pressed,
          ]}>
          <Text style={styles.iconGlyph}>⎙</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={toggleCookMode}
        accessibilityRole="button"
        accessibilityState={{ selected: cookMode }}
        accessibilityLabel={cookMode ? 'Turn cook mode off' : 'Turn cook mode on'}
        hitSlop={6}
        style={({ pressed }) => [styles.cookBtn, cookMode && styles.cookBtnOn, pressed && styles.pressed]}>
        <Text style={[styles.cookLabel, cookMode && styles.cookLabelOn]}>{cookMode ? 'Cook on' : 'Cook'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  recipeChrome: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    minWidth: 0,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    maxWidth: 120,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  backChevron: { color: colors.accent, fontSize: 14, fontWeight: '800' },
  backLabel: { color: colors.accent, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  iconBtnDisabled: { opacity: 0.45 },
  iconGlyph: { color: colors.textMuted, fontSize: 16, fontWeight: '700', lineHeight: 18 },
  iconGlyphOn: { color: colors.accent },
  cookBtn: {
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cookBtnOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  cookLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '800' },
  cookLabelOn: { color: colors.accent },
  pressed: { opacity: 0.85 },
});
