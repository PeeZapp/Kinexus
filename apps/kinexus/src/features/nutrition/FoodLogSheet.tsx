import type {
  BarcodeFoodProduct,
  FoodCatalogEntry,
  FoodLogDraft,
  FoodLogEntry,
  FoodLogSource,
} from '@kinexus/domain';
import { draftFromMacros, normalizeMacros, scaleFoodServing, searchFoodCatalog } from '@kinexus/domain';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Btn } from '@/src/features/household/ui';
import { OptionTiles } from '@/src/features/household/option-tiles';
import { Sheet } from '@/src/features/meals/meals-kit';
import {
  pickRecipePhoto,
  uploadRecipePhoto,
} from '@/src/features/meals/recipes/recipe-photo-import';
import { listRecentFoodLogFoods } from '@/src/features/nutrition/api';
import { BarcodeScanPanel } from '@/src/features/nutrition/BarcodeScanPanel';
import { logFoodFromPhoto, logFoodFromText, lookupBarcodeFood } from '@/src/features/nutrition/nutrition-api';
import { useNutritionPerson } from '@/src/features/nutrition/use-nutrition';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useHousehold } from '@/src/lib/household';

type Mode = 'catalog' | 'barcode' | 'manual' | 'ai_text' | 'ai_photo';

type RecentFood = Pick<FoodLogEntry, 'name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'source'>;

type Props = {
  visible: boolean;
  onClose: () => void;
  onSave: (draft: FoodLogDraft) => Promise<void>;
  initial?: FoodLogEntry | FoodLogDraft | null;
  title?: string;
};

const MODES: { key: Mode; label: string }[] = [
  { key: 'catalog', label: 'Catalog' },
  { key: 'barcode', label: 'Scan' },
  { key: 'manual', label: 'Manual' },
  { key: 'ai_text', label: 'Tell AI' },
  { key: 'ai_photo', label: 'Photo' },
];

function sourceForMode(mode: Mode): FoodLogSource {
  if (mode === 'catalog') return 'catalog';
  if (mode === 'barcode') return 'barcode';
  if (mode === 'ai_text') return 'ai_text';
  if (mode === 'ai_photo') return 'ai_photo';
  return 'manual';
}

function scaleBarcodeMacros(product: BarcodeFoodProduct, grams: number) {
  const factor = grams / 100;
  return normalizeMacros({
    calories: product.calories100g * factor,
    protein: product.protein100g * factor,
    carbs: product.carbs100g * factor,
    fat: product.fat100g * factor,
  });
}

function defaultAmountFor(entry: FoodCatalogEntry): string {
  return String(entry.baseAmount);
}

export function FoodLogSheet({ visible, onClose, onSave, initial, title }: Props) {
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;
  const editing = Boolean(initial && 'id' in initial);
  const [mode, setMode] = useState<Mode>('catalog');
  const [name, setName] = useState('');
  const [calories, setCalories] = useState('0');
  const [protein, setProtein] = useState('0');
  const [carbs, setCarbs] = useState('0');
  const [fat, setFat] = useState('0');
  const [note, setNote] = useState('');
  const [prompt, setPrompt] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<FoodCatalogEntry | null>(null);
  const [barcodeProduct, setBarcodeProduct] = useState<BarcodeFoodProduct | null>(null);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [amount, setAmount] = useState('100');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<FoodLogSource>('catalog');

  const recentQuery = useQuery({
    queryKey: ['nutrition', 'recent-foods', householdId, personId],
    enabled: Boolean(visible && householdId && personId && !editing),
    queryFn: () =>
      listRecentFoodLogFoods({
        householdId: householdId!,
        personId: personId!,
        limit: 12,
      }),
  });

  const catalogMatches = useMemo(() => searchFoodCatalog(search, 30), [search]);

  const filteredRecent = useMemo(() => {
    const rows = recentQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => row.name.toLowerCase().includes(q));
  }, [recentQuery.data, search]);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setPrompt('');
    setSearch('');
    setSelected(null);
    setBarcodeProduct(null);
    setBarcodeInput('');
    setBusy(false);
    if (initial) {
      setName(initial.name);
      setCalories(String(initial.calories));
      setProtein(String(initial.protein));
      setCarbs(String(initial.carbs));
      setFat(String(initial.fat));
      setNote(initial.note ?? '');
      setSource(initial.source);
      setMode(
        initial.source === 'ai_photo'
          ? 'ai_photo'
          : initial.source === 'ai_text'
            ? 'ai_text'
            : initial.source === 'catalog'
              ? 'catalog'
              : initial.source === 'barcode'
                ? 'barcode'
                : 'manual',
      );
      return;
    }
    setName('');
    setCalories('0');
    setProtein('0');
    setCarbs('0');
    setFat('0');
    setNote('');
    setSource('catalog');
    setMode('catalog');
    setAmount('100');
  }, [initial, visible]);

  useEffect(() => {
    if (!selected) return;
    const amountNum = Number(amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      setCalories('0');
      setProtein('0');
      setCarbs('0');
      setFat('0');
      return;
    }
    const macros = normalizeMacros(scaleFoodServing(selected, amountNum, selected.baseUnit));
    setName(selected.name);
    setCalories(String(macros.calories));
    setProtein(String(macros.protein));
    setCarbs(String(macros.carbs));
    setFat(String(macros.fat));
    setSource('catalog');
  }, [selected, amount]);

  useEffect(() => {
    if (!barcodeProduct) return;
    const grams = Number(amount);
    if (!Number.isFinite(grams) || grams <= 0) {
      setCalories('0');
      setProtein('0');
      setCarbs('0');
      setFat('0');
      return;
    }
    const macros = scaleBarcodeMacros(barcodeProduct, grams);
    const label = barcodeProduct.brands
      ? `${barcodeProduct.name} (${barcodeProduct.brands})`
      : barcodeProduct.name;
    setName(label.slice(0, 160));
    setCalories(String(macros.calories));
    setProtein(String(macros.protein));
    setCarbs(String(macros.carbs));
    setFat(String(macros.fat));
    setSource('barcode');
  }, [barcodeProduct, amount]);

  function applyDraft(draft: FoodLogDraft) {
    setSelected(null);
    setBarcodeProduct(null);
    setName(draft.name);
    setCalories(String(draft.calories));
    setProtein(String(draft.protein));
    setCarbs(String(draft.carbs));
    setFat(String(draft.fat));
    setNote(draft.note ?? '');
    setSource(draft.source);
  }

  function pickCatalog(entry: FoodCatalogEntry) {
    setBarcodeProduct(null);
    setSelected(entry);
    setAmount(defaultAmountFor(entry));
    setError(null);
  }

  async function lookupBarcode(code: string) {
    const raw = code.trim();
    if (!raw) {
      setError('Enter or scan a barcode.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const product = await lookupBarcodeFood(raw);
      setSelected(null);
      setBarcodeProduct(product);
      setBarcodeInput(product.barcode);
      setAmount(String(product.servingQtyG && product.servingQtyG > 0 ? product.servingQtyG : 100));
    } catch (err) {
      setBarcodeProduct(null);
      setError(err instanceof Error ? err.message : 'Barcode lookup failed.');
    } finally {
      setBusy(false);
    }
  }

  function pickRecent(row: RecentFood) {
    applyDraft(
      draftFromMacros(row.source === 'catalog' ? 'catalog' : row.source, {
        name: row.name,
        calories: row.calories,
        protein: row.protein,
        carbs: row.carbs,
        fat: row.fat,
      }),
    );
    setMode('manual');
  }

  async function runTextEstimate() {
    if (!householdId) return;
    const text = prompt.trim();
    if (!text) {
      setError('Describe what you ate.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await logFoodFromText(text, householdId);
      applyDraft(
        draftFromMacros('ai_text', {
          name: result.value.name,
          calories: result.value.calories,
          protein: result.value.protein,
          carbs: result.value.carbs,
          fat: result.value.fat,
          note: result.value.note,
        }),
      );
      setMode('manual');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI estimate failed.');
    } finally {
      setBusy(false);
    }
  }

  async function runPhotoEstimate() {
    if (!householdId) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await pickRecipePhoto();
      if (!photo) {
        setBusy(false);
        return;
      }
      const imageUrl = await uploadRecipePhoto(householdId, photo);
      const result = await logFoodFromPhoto(imageUrl, householdId, prompt.trim() || undefined);
      applyDraft(
        draftFromMacros('ai_photo', {
          name: result.value.name,
          calories: result.value.calories,
          protein: result.value.protein,
          carbs: result.value.carbs,
          fat: result.value.fat,
          note: result.value.note,
        }),
      );
      setMode('manual');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo estimate failed.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Add a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const macros = normalizeMacros({
        calories: Number(calories),
        protein: Number(protein),
        carbs: Number(carbs),
        fat: Number(fat),
      });
      await onSave({
        name: trimmed,
        ...macros,
        note: note.trim() || null,
        source: source || sourceForMode(mode),
        slotKey: initial && 'slotKey' in initial ? initial.slotKey : null,
        recipeId: initial && 'recipeId' in initial ? initial.recipeId : null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  const showCatalogBrowser = mode === 'catalog' && !editing && !selected;
  const showBarcodeLookup = mode === 'barcode' && !editing && !barcodeProduct;
  const showBarcodePortion = mode === 'barcode' && !editing && barcodeProduct != null;
  const showManualForm = editing || mode === 'manual';

  return (
    <Sheet visible={visible} title={title ?? (editing ? 'Edit entry' : 'Log food')} onClose={onClose}>
      {!editing ? (
        <OptionTiles
          label="How"
          rows={MODES.map((item) => ({
            key: item.key,
            label: item.label,
            active: mode === item.key,
            onPress: () => {
              setMode(item.key);
              setSelected(null);
              setBarcodeProduct(null);
              setError(null);
              if (item.key === 'catalog' || item.key === 'barcode') {
                setSource(item.key);
                setName('');
                setCalories('0');
                setProtein('0');
                setCarbs('0');
                setFat('0');
              }
            },
          }))}
        />
      ) : null}

      {showCatalogBrowser ? (
        <View style={styles.block}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search foods"
            placeholderTextColor={colors.textDim}
            style={styles.input}
            autoFocus
          />

          {filteredRecent.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.label}>Recent</Text>
              {filteredRecent.map((row) => (
                <FoodRow
                  key={`recent:${row.name}`}
                  title={row.name}
                  subtitle={`${row.calories} kcal · P${row.protein} C${row.carbs} F${row.fat}`}
                  onPress={() => pickRecent(row)}
                />
              ))}
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.label}>Foods</Text>
            {catalogMatches.map((entry) => (
              <FoodRow
                key={entry.id}
                title={entry.name}
                subtitle={`${entry.calories} kcal / ${entry.defaultServingLabel ?? `${entry.baseAmount}${entry.baseUnit}`}`}
                onPress={() => pickCatalog(entry)}
              />
            ))}
            {catalogMatches.length === 0 ? <Text style={styles.empty}>No foods match.</Text> : null}
          </View>
        </View>
      ) : null}

      {showBarcodeLookup ? (
        <View style={styles.block}>
          <Text style={styles.label}>Barcode</Text>
          <TextInput
            value={barcodeInput}
            onChangeText={setBarcodeInput}
            placeholder="EAN / UPC"
            placeholderTextColor={colors.textDim}
            keyboardType="number-pad"
            style={styles.input}
          />
          <Btn
            label={busy ? 'Looking up…' : 'Look up'}
            onPress={() => void lookupBarcode(barcodeInput)}
            busy={busy}
          />
          <BarcodeScanPanel disabled={busy} onScan={(code) => void lookupBarcode(code)} />
        </View>
      ) : null}

      {showBarcodePortion && barcodeProduct ? (
        <View style={styles.block}>
          <Pressable
            onPress={() => {
              setBarcodeProduct(null);
              setName('');
              setCalories('0');
              setProtein('0');
              setCarbs('0');
              setFat('0');
            }}
            hitSlop={8}
          >
            <Text style={styles.back}>← Scan again</Text>
          </Pressable>
          <Text style={styles.selectedName}>{barcodeProduct.name}</Text>
          {barcodeProduct.brands ? <Text style={styles.foodSub}>{barcodeProduct.brands}</Text> : null}
          <Text style={styles.foodSub}>
            {barcodeProduct.calories100g} kcal / 100g
            {barcodeProduct.servingLabel ? ` · serve ${barcodeProduct.servingLabel}` : ''}
          </Text>
          <Text style={styles.label}>Amount (g)</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="100"
            placeholderTextColor={colors.textDim}
            style={styles.input}
          />
          <View style={styles.macroGrid}>
            <MacroField label="kcal" value={calories} onChangeText={setCalories} />
            <MacroField label="Protein" value={protein} onChangeText={setProtein} />
            <MacroField label="Carbs" value={carbs} onChangeText={setCarbs} />
            <MacroField label="Fat" value={fat} onChangeText={setFat} />
          </View>
          <Text style={styles.label}>Note</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Optional"
            placeholderTextColor={colors.textDim}
            style={styles.input}
          />
          <Btn label={busy ? 'Saving…' : 'Save'} onPress={() => void save()} busy={busy} />
        </View>
      ) : null}

      {mode === 'catalog' && selected && !editing ? (
        <View style={styles.block}>
          <Pressable onPress={() => setSelected(null)} hitSlop={8}>
            <Text style={styles.back}>← Foods</Text>
          </Pressable>
          <Text style={styles.selectedName}>{selected.name}</Text>
          <Text style={styles.label}>Amount ({selected.baseUnit})</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder={defaultAmountFor(selected)}
            placeholderTextColor={colors.textDim}
            style={styles.input}
          />
          <View style={styles.macroGrid}>
            <MacroField label="kcal" value={calories} onChangeText={setCalories} />
            <MacroField label="Protein" value={protein} onChangeText={setProtein} />
            <MacroField label="Carbs" value={carbs} onChangeText={setCarbs} />
            <MacroField label="Fat" value={fat} onChangeText={setFat} />
          </View>
          <Text style={styles.label}>Note</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Optional"
            placeholderTextColor={colors.textDim}
            style={styles.input}
          />
          <Btn label={busy ? 'Saving…' : 'Save'} onPress={() => void save()} busy={busy} />
        </View>
      ) : null}

      {mode === 'ai_text' && !editing ? (
        <View style={styles.block}>
          <Text style={styles.label}>What did you eat?</Text>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            placeholder="e.g. chicken rice bowl with avocado"
            placeholderTextColor={colors.textDim}
            style={[styles.input, styles.multiline]}
            multiline
          />
          <Btn label={busy ? 'Estimating…' : 'Estimate'} onPress={() => void runTextEstimate()} busy={busy} />
        </View>
      ) : null}

      {mode === 'ai_photo' && !editing ? (
        <View style={styles.block}>
          <Text style={styles.label}>Optional hint</Text>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            placeholder="e.g. lunch plate"
            placeholderTextColor={colors.textDim}
            style={styles.input}
          />
          <Btn
            label={busy ? 'Reading photo…' : 'Choose photo'}
            onPress={() => void runPhotoEstimate()}
            busy={busy}
          />
        </View>
      ) : null}

      {showManualForm ? (
        <View style={styles.block}>
          <Text style={styles.label}>Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Meal name"
            placeholderTextColor={colors.textDim}
            style={styles.input}
          />
          <View style={styles.macroGrid}>
            <MacroField label="kcal" value={calories} onChangeText={setCalories} />
            <MacroField label="Protein" value={protein} onChangeText={setProtein} />
            <MacroField label="Carbs" value={carbs} onChangeText={setCarbs} />
            <MacroField label="Fat" value={fat} onChangeText={setFat} />
          </View>
          <Text style={styles.label}>Note</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Optional"
            placeholderTextColor={colors.textDim}
            style={styles.input}
          />
          <Btn label={busy ? 'Saving…' : 'Save'} onPress={() => void save()} busy={busy} />
        </View>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {busy && mode !== 'manual' && mode !== 'catalog' ? (
        <View style={styles.busyRow}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}
    </Sheet>
  );
}

function FoodRow({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.foodRow, pressed && styles.foodRowPressed]}
      accessibilityRole="button"
    >
      <Text style={styles.foodTitle}>{title}</Text>
      <Text style={styles.foodSub}>{subtitle}</Text>
    </Pressable>
  );
}

function MacroField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  return (
    <View style={styles.macroField}>
      <Text style={styles.macroLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType="number-pad"
        placeholderTextColor={colors.textDim}
        style={styles.macroInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    gap: space.sm,
    marginTop: space.md,
  },
  section: {
    gap: 6,
    marginTop: space.sm,
  },
  label: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
  },
  multiline: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
  foodRow: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 2,
  },
  foodRowPressed: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  foodTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  foodSub: {
    color: colors.textDim,
    fontSize: 12,
  },
  empty: {
    color: colors.textDim,
    fontSize: 13,
    paddingVertical: 8,
  },
  back: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '600',
  },
  selectedName: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  macroGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  macroField: {
    flexGrow: 1,
    flexBasis: '46%',
    gap: 6,
  },
  macroLabel: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
  },
  macroInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
    color: colors.text,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '700',
  },
  error: {
    color: colors.danger,
    marginTop: space.md,
    fontSize: 13,
  },
  busyRow: {
    marginTop: space.md,
    alignItems: 'center',
  },
});
