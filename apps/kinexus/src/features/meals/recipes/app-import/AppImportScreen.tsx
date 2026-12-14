import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { BackLink, Btn, Card, Field } from '@/src/features/household/ui';
import { isRestrictedPicker } from '@/src/features/meals/picker-access';
import { RecipePhoto } from '@/src/features/meals/RecipePhoto';
import { useMealsSync } from '@/src/features/meals/use-meals-sync';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';

import { APP_LABELS, normaliseRecipeName, type ImportedRecipe, type RecipeApp } from './common';
import { readRecipeExport } from './read-export';
import { saveImportedRecipes, type ImportOutcome, type ImportProgress } from './save';

const APPS: { app: RecipeApp; file: string }[] = [
  { app: 'paprika', file: '.paprikarecipes' },
  { app: 'mela', file: '.melarecipes' },
  { app: 'recipekeeper', file: '.zip' },
  { app: 'copymethat', file: '.zip' },
  { app: 'plantoeat', file: '.csv / .txt' },
];

const ACCEPT = '.paprikarecipes,.paprikarecipe,.melarecipes,.melarecipe,.zip,.html,.htm,.csv,.txt';

function pickFile(): Promise<File | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

type Phase =
  | { kind: 'pick' }
  | { kind: 'review'; app: RecipeApp; recipes: ImportedRecipe[]; skipped: number }
  | { kind: 'saving'; progress: ImportProgress }
  | { kind: 'done'; outcome: ImportOutcome };

export function AppImportScreen({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const meals = useMealsSync();
  const { user } = useAuth();
  const { activeHousehold, role, people } = useHousehold();
  const householdId = activeHousehold?.id ?? null;
  const userId = user && !user.isDevBypass ? user.id : null;
  const restricted = isRestrictedPicker({ role, people, userId });

  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const [expected, setExpected] = useState<RecipeApp | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');

  const existing = useMemo(
    () => new Set(meals.recipes.filter((r) => !r.removed).map((r) => normaliseRecipeName(r.name))),
    [meals.recipes],
  );

  const blocked = restricted
    ? 'Ask an adult to import recipes.'
    : !meals.online
      ? 'Importing needs a connection.'
      : Platform.OS !== 'web'
        ? 'Open Kinexus in a browser to import a file.'
        : null;

  const choose = async (app: RecipeApp | null) => {
    setExpected(app);
    setError(null);
    const file = await pickFile();
    if (!file) return;
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const result = readRecipeExport(file.name, bytes);
      if (!result.app || result.recipes.length === 0) {
        setError(
          app
            ? `No ${APP_LABELS[app]} recipes found in ${file.name}.`
            : `${file.name} isn't an export Kinexus can read.`,
        );
        return;
      }
      // Pre-tick everything new; likely duplicates start unticked.
      const seen = new Set<string>();
      const ticked = new Set<string>();
      for (const r of result.recipes) {
        const n = normaliseRecipeName(r.draft.name);
        if (!existing.has(n) && !seen.has(n)) ticked.add(r.key);
        seen.add(n);
      }
      setSelected(ticked);
      setQuery('');
      setPhase({ kind: 'review', app: result.app, recipes: result.recipes, skipped: result.skipped });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that file');
    } finally {
      setReading(false);
    }
  };

  const save = async (recipes: ImportedRecipe[]) => {
    if (!householdId) return;
    const picked = recipes.filter((r) => selected.has(r.key));
    if (!picked.length) return;
    setPhase({ kind: 'saving', progress: { done: 0, total: picked.length, phase: 'recipes' } });
    try {
      const outcome = await saveImportedRecipes(householdId, picked, (progress) =>
        setPhase({ kind: 'saving', progress }),
      );
      await queryClient.invalidateQueries({ queryKey: ['meals', 'recipes', householdId] });
      setPhase({ kind: 'done', outcome });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
      setPhase({ kind: 'pick' });
    }
  };

  const back = embedded ? null : (
    <BackLink label="Import" onPress={() => router.navigate('/meals/recipes/import' as Href)} />
  );

  if (phase.kind === 'review') {
    return (
      <ReviewList
        phase={phase}
        existing={existing}
        selected={selected}
        setSelected={setSelected}
        query={query}
        setQuery={setQuery}
        onBack={() => setPhase({ kind: 'pick' })}
        onImport={() => void save(phase.recipes)}
      />
    );
  }

  if (phase.kind === 'saving') {
    const { done, total, phase: step } = phase.progress;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return (
      <View style={styles.center}>
        <Text style={styles.title}>{step === 'recipes' ? 'Adding recipes' : 'Adding photos'}</Text>
        <Text style={styles.muted}>
          {done} / {total}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>
      </View>
    );
  }

  if (phase.kind === 'done') {
    const { saved, failed, photosFailed } = phase.outcome;
    return (
      <View style={styles.center}>
        <Text style={styles.bigIcon}>📚</Text>
        <Text style={styles.title}>
          {saved} recipe{saved === 1 ? '' : 's'} added
        </Text>
        {photosFailed > 0 ? <Text style={styles.muted}>{photosFailed} photos couldn't be added</Text> : null}
        {failed.length > 0 ? (
          <Card style={styles.failedCard}>
            <Text style={styles.label}>Not added</Text>
            {failed.slice(0, 20).map((f) => (
              <Text key={f.name} style={styles.muted} numberOfLines={1}>
                {f.name}
              </Text>
            ))}
          </Card>
        ) : null}
        <View style={styles.row}>
          {!embedded ? <Btn label="View recipes" onPress={() => router.navigate('/meals/recipes' as Href)} /> : null}
          <Btn label="Import more" variant="secondary" onPress={() => setPhase({ kind: 'pick' })} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.pick}>
      {back}
      <Text style={styles.title}>Import from another app</Text>
      <View style={styles.grid}>
        {APPS.map(({ app, file }) => (
          <Pressable
            key={app}
            disabled={!!blocked || reading}
            onPress={() => void choose(app)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.tile, (!!blocked || reading) && styles.disabled, pressed && styles.pressed]}>
            <Text style={styles.tileName}>{APP_LABELS[app]}</Text>
            <Text style={styles.tileFile}>{reading && expected === app ? 'Reading…' : file}</Text>
          </Pressable>
        ))}
      </View>
      <Btn
        label={reading && !expected ? 'Reading…' : 'Choose any export file'}
        variant="ghost"
        disabled={!!blocked || reading}
        onPress={() => void choose(null)}
      />
      {blocked ? <Text style={styles.muted}>{blocked}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function ReviewList({
  phase,
  existing,
  selected,
  setSelected,
  query,
  setQuery,
  onBack,
  onImport,
}: {
  phase: Extract<Phase, { kind: 'review' }>;
  existing: ReadonlySet<string>;
  selected: Set<string>;
  setSelected: (next: Set<string>) => void;
  query: string;
  setQuery: (q: string) => void;
  onBack: () => void;
  onImport: () => void;
}) {
  const q = query.trim().toLowerCase();
  const shown = q ? phase.recipes.filter((r) => r.draft.name.toLowerCase().includes(q)) : phase.recipes;
  const dupes = phase.recipes.filter((r) => existing.has(normaliseRecipeName(r.draft.name))).length;
  const toggle = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  };
  const setMany = (on: boolean) => {
    const next = new Set(selected);
    for (const r of shown) {
      if (on) next.add(r.key);
      else next.delete(r.key);
    }
    setSelected(next);
  };

  return (
    <View style={styles.flex}>
      <FlatList
        data={shown}
        keyExtractor={(r) => r.key}
        contentContainerStyle={styles.list}
        initialNumToRender={30}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.header}>
            <BackLink label="Choose another file" onPress={onBack} />
            <Text style={styles.title}>
              {phase.recipes.length} from {APP_LABELS[phase.app]}
            </Text>
            {dupes > 0 || phase.skipped > 0 ? (
              <Text style={styles.muted}>
                {[dupes > 0 ? `${dupes} already in your library` : '', phase.skipped > 0 ? `${phase.skipped} unreadable` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            ) : null}
            <Field label="Search" value={query} onChangeText={setQuery} placeholder="Recipe name" />
            <View style={styles.row}>
              <View style={styles.flex} />
              <Btn label="None" variant="ghost" compact onPress={() => setMany(false)} />
              <Btn label={`All ${shown.length}`} variant="ghost" compact onPress={() => setMany(true)} />
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <ReviewRow
            recipe={item}
            on={selected.has(item.key)}
            duplicate={existing.has(normaliseRecipeName(item.draft.name))}
            onPress={toggle}
          />
        )}
      />
      <View style={styles.footer}>
        <Text style={styles.footerCount}>{selected.size} selected</Text>
        <Btn label={`Import ${selected.size}`} disabled={!selected.size} onPress={onImport} />
      </View>
    </View>
  );
}

const ReviewRow = memo(function ReviewRow({
  recipe,
  on,
  duplicate,
  onPress,
}: {
  recipe: ImportedRecipe;
  on: boolean;
  duplicate: boolean;
  onPress: (key: string) => void;
}) {
  const ingredients = recipe.draft.ingredients?.length ?? 0;
  const steps = recipe.draft.method?.length ?? 0;
  return (
    <Pressable
      onPress={() => onPress(recipe.key)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [styles.item, on && styles.itemOn, pressed && styles.pressed]}>
      <View style={[styles.mark, on && styles.markOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
      <RecipePhoto uri={recipe.image?.kind === 'url' ? recipe.image.url : undefined} emoji="🍽️" size={44} />
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>
          {recipe.draft.name}
        </Text>
        <Text style={[styles.meta, ingredients === 0 && styles.warn]} numberOfLines={1}>
          {ingredients === 0 ? 'No ingredients found' : `${ingredients} ingredients · ${steps} steps`}
          {recipe.image ? ' · photo' : ''}
        </Text>
      </View>
      {duplicate ? <Text style={styles.dupe}>In library</Text> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pick: { padding: space.md, gap: space.md, maxWidth: 720, width: '100%', alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.lg },
  title: { color: colors.text, fontSize: 20, fontWeight: '800' },
  label: { color: colors.textDim, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  muted: { color: colors.textMuted, fontSize: 13 },
  error: { color: colors.danger, fontSize: 13 },
  bigIcon: { fontSize: 40 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: {
    flexGrow: 1,
    flexBasis: 150,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space.md,
    gap: 4,
  },
  tileName: { color: colors.text, fontSize: 16, fontWeight: '700' },
  tileFile: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  track: { width: 260, height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.accent },
  failedCard: { gap: 4, maxWidth: 420, width: '100%' },
  list: { padding: space.md, gap: 8, paddingBottom: 96, maxWidth: 760, width: '100%', alignSelf: 'center' },
  header: { gap: space.sm, marginBottom: space.xs },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 10,
  },
  itemOn: { borderColor: colors.accentMuted },
  mark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tick: { color: colors.bg, fontSize: 13, fontWeight: '900' },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  warn: { color: colors.warning },
  dupe: { color: colors.warning, fontSize: 12, fontWeight: '700' },
  footer: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    bottom: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    borderRadius: radius.lg,
    padding: space.xs,
    paddingLeft: space.sm,
    maxWidth: 728,
    alignSelf: 'center',
  },
  footerCount: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' },
});
