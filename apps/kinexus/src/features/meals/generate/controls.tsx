import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  CORE_SLOTS,
  DAYS,
  DAY_LABELS,
  OPTIONAL_SLOTS,
  MEAL_SLOTS,
  type Day,
  type MealPrepStyle,
  type MealSlotKey,
  type NutritionGoals,
} from '@kinexus/domain';

import { Card } from '@/src/features/household/ui';
import { colors, radius } from '@/src/features/shell/theme';
import { Segmented } from '@/src/features/train/ui';

import { GOAL_PRESETS, goalsMatch } from './presets';

export type GenerateMode = 'weekly' | 'meal_prep';

const slotLabel = (slot: MealSlotKey) => MEAL_SLOTS.find((s) => s.key === slot)?.label ?? slot;

/* ------------------------------------------------------------------ */
/* Layout primitives (Settings pattern: titled card → labelled rows)   */
/* ------------------------------------------------------------------ */

export function GenerateCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card>
      <View style={styles.cardHead}>
        <View style={styles.cardHeadCopy}>
          <Text style={styles.heading}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {action}
      </View>
      {children}
    </Card>
  );
}

function Row({
  label,
  hint,
  action,
  children,
}: {
  label: string;
  hint?: string | null;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <Text style={styles.rowLabel}>{label}</Text>
        {action}
      </View>
      {children}
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button">
      <Text style={styles.textAction}>{label}</Text>
    </Pressable>
  );
}

/** Equal-width option tiles laid out in fixed columns — no ragged chip rows. */
function OptionGrid<T extends string | number>({
  options,
  isActive,
  onPress,
  columns,
}: {
  options: readonly { value: T; label: string }[];
  isActive: (value: T) => boolean;
  onPress: (value: T) => void;
  columns: number;
}) {
  const rows: (typeof options)[number][][] = [];
  for (let i = 0; i < options.length; i += columns) rows.push(options.slice(i, i + columns));
  return (
    <View style={styles.grid}>
      {rows.map((cells, rowIndex) => (
        <View key={rowIndex} style={styles.gridRow}>
          {cells.map((opt) => {
            const active = isActive(opt.value);
            return (
              <Pressable
                key={String(opt.value)}
                onPress={() => onPress(opt.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [styles.tile, active && styles.tileOn, pressed && styles.pressed]}>
                <Text style={[styles.tileLabel, active && styles.tileLabelOn]} numberOfLines={1}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
          {Array.from({ length: columns - cells.length }, (_, i) => (
            <View key={`pad-${i}`} style={styles.tileSpacer} />
          ))}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

export function GenerateModePicker({
  mode,
  onChange,
}: {
  mode: GenerateMode;
  onChange: (mode: GenerateMode) => void;
}) {
  return (
    <Segmented
      value={mode}
      options={[
        { value: 'weekly', label: 'Weekly' },
        { value: 'meal_prep', label: 'Meal prep' },
      ]}
      onChange={onChange}
    />
  );
}

export function AudiencePicker({
  people,
  selectedIds,
  onChange,
  desktop,
}: {
  people: readonly { id: string; name: string }[];
  selectedIds: readonly string[];
  onChange: (ids: string[]) => void;
  desktop: boolean;
}) {
  if (people.length === 0) return null;
  const family = selectedIds.length === 0;
  // First names fit the tiles; fall back to the full name when two people share one.
  const first = (name: string) => name.trim().split(/\s+/)[0] || name;
  const firstCounts = new Map<string, number>();
  for (const p of people) firstCounts.set(first(p.name), (firstCounts.get(first(p.name)) ?? 0) + 1);
  const options = [
    { value: '__family', label: 'Family' },
    ...people.map((p) => ({ value: p.id, label: firstCounts.get(first(p.name)) === 1 ? first(p.name) : p.name })),
  ];
  return (
    <Row label="For">
      <OptionGrid
        columns={desktop ? 4 : 3}
        options={options}
        isActive={(id) => (id === '__family' ? family : selectedIds.includes(id))}
        onPress={(id) => {
          if (id === '__family') return onChange([]);
          if (family) return onChange([id]);
          onChange(selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
        }}
      />
    </Row>
  );
}

export function DayPicker({
  availableDays,
  selected,
  onToggle,
  onSelectAll,
}: {
  availableDays: readonly Day[];
  selected: ReadonlySet<Day>;
  onToggle: (day: Day) => void;
  onSelectAll: () => void;
}) {
  if (availableDays.length === 0) return null;
  const allSelected = availableDays.every((day) => selected.has(day));
  return (
    <Row
      label="Days"
      action={allSelected ? null : <TextAction label="Select all" onPress={onSelectAll} />}>
      <OptionGrid
        columns={7}
        options={availableDays.map((day) => ({ value: day, label: DAY_LABELS[day].slice(0, 3) }))}
        isActive={(day) => selected.has(day)}
        onPress={onToggle}
      />
    </Row>
  );
}

export function MealPrepControls({
  style,
  onChangeStyle,
  cookDay,
  onChangeCookDay,
  dishCount,
  onChangeDishCount,
  daysToCover,
  onChangeDaysToCover,
  maxDaysToCover,
}: {
  style: MealPrepStyle;
  onChangeStyle: (style: MealPrepStyle) => void;
  cookDay: Day;
  onChangeCookDay: (day: Day) => void;
  dishCount: number;
  onChangeDishCount: (count: number) => void;
  daysToCover: number;
  onChangeDaysToCover: (days: number) => void;
  maxDaysToCover: number;
}) {
  const dayOptions = [3, 5, 7].filter((n) => n <= maxDaysToCover);
  if (dayOptions.length === 0 || dayOptions[dayOptions.length - 1] !== maxDaysToCover) {
    dayOptions.push(maxDaysToCover);
  }

  return (
    <>
      <Row label="Style">
        <Segmented
          value={style}
          options={[
            { value: 'week_portions', label: 'Week portions' },
            { value: 'freezer_batch', label: 'Freezer batch' },
          ]}
          onChange={onChangeStyle}
        />
      </Row>
      <Row label="Cook day">
        <OptionGrid
          columns={7}
          options={DAYS.map((day) => ({ value: day, label: DAY_LABELS[day].slice(0, 3) }))}
          isActive={(day) => cookDay === day}
          onPress={onChangeCookDay}
        />
      </Row>
      <View style={styles.pair}>
        <View style={styles.pairCol}>
          <Row label="Dishes">
            <Segmented
              value={String(dishCount)}
              options={[1, 2, 3].map((n) => ({ value: String(n), label: String(n) }))}
              onChange={(v) => onChangeDishCount(Number(v))}
            />
          </Row>
        </View>
        <View style={styles.pairCol}>
          <Row label="Days covered">
            <Segmented
              value={String(daysToCover)}
              options={dayOptions.map((n) => ({ value: String(n), label: String(n) }))}
              onChange={(v) => onChangeDaysToCover(Number(v))}
            />
          </Row>
        </View>
      </View>
    </>
  );
}

export function SlotPicker({
  selected,
  onToggle,
  desktop,
}: {
  selected: ReadonlySet<MealSlotKey>;
  onToggle: (slot: MealSlotKey) => void;
  desktop: boolean;
}) {
  return (
    <>
      <Row label="Main meals">
        <OptionGrid
          columns={3}
          options={CORE_SLOTS.map((slot) => ({ value: slot, label: slotLabel(slot) }))}
          isActive={(slot) => selected.has(slot)}
          onPress={onToggle}
        />
      </Row>
      <Row label="Snacks & extras">
        <OptionGrid
          columns={desktop ? 4 : 2}
          options={OPTIONAL_SLOTS.map((slot) => ({ value: slot, label: slotLabel(slot) }))}
          isActive={(slot) => selected.has(slot)}
          onPress={onToggle}
        />
      </Row>
    </>
  );
}

export function ServesPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
}) {
  const count = value ?? null;
  const asWritten = count == null;
  return (
    <Row label="Serves" hint="Scale every recipe to this many serves.">
      <View style={styles.gridRow}>
        <Pressable
          onPress={() => onChange(null)}
          accessibilityRole="button"
          accessibilityState={{ selected: asWritten }}
          style={({ pressed }) => [styles.tile, asWritten && styles.tileOn, pressed && styles.pressed]}>
          <Text style={[styles.tileLabel, asWritten && styles.tileLabelOn]}>As written</Text>
        </Pressable>
        <View style={[styles.stepper, !asWritten && styles.tileOn]}>
          <StepButton
            glyph="−"
            label="Fewer serves"
            disabled={asWritten || count <= 1}
            onPress={() => count != null && onChange(Math.max(1, count - 1))}
          />
          <Text style={[styles.stepperValue, !asWritten && styles.tileLabelOn]}>{count ?? '—'}</Text>
          <StepButton
            glyph="+"
            label="More serves"
            disabled={count != null && count >= 24}
            onPress={() => onChange(count == null ? 2 : Math.min(24, count + 1))}
          />
        </View>
      </View>
    </Row>
  );
}

export function WeeklyBudgetField({
  value,
  onChange,
  lines,
}: {
  value: string;
  onChange: (next: string) => void;
  lines: readonly string[];
}) {
  return (
    <Row label="Weekly budget">
      <View style={styles.inputWrap}>
        <Text style={styles.inputPrefix}>$</Text>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="Optional"
          placeholderTextColor={colors.textDim}
          keyboardType="decimal-pad"
          accessibilityLabel="Weekly food budget"
          style={styles.input}
        />
      </View>
      {lines.map((line) => (
        <Text key={line} style={styles.hint}>
          {line}
        </Text>
      ))}
    </Row>
  );
}

export function GoalsEditor({
  goals,
  onChange,
  desktop,
  collapsible = !desktop,
}: {
  goals: NutritionGoals;
  onChange: (next: NutritionGoals) => void;
  desktop: boolean;
  collapsible?: boolean;
}) {
  const [open, setOpen] = useState(!collapsible);
  const activePreset = GOAL_PRESETS.find((preset) => goalsMatch(goals, preset.goals));
  const summary = `${activePreset ? activePreset.name : 'Custom'} · ${goals.calories} kcal · ${goals.protein}g protein`;

  const fields = [
    { key: 'calories', label: 'Calories', unit: 'kcal', min: 800, max: 4500, step: 50 },
    { key: 'protein', label: 'Protein', unit: 'g', min: 40, max: 300, step: 5 },
    { key: 'carbs', label: 'Carbs', unit: 'g', min: 20, max: 500, step: 5 },
    { key: 'fat', label: 'Fat', unit: 'g', min: 20, max: 200, step: 5 },
  ] as const;
  const fieldRows = desktop ? [fields.slice(0, 2), fields.slice(2)] : fields.map((f) => [f]);

  return (
    <GenerateCard
      title="Daily goals"
      subtitle={summary}
      action={
        collapsible ? (
          <Pressable
            onPress={() => setOpen((v) => !v)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={open ? 'Hide daily goals' : 'Edit daily goals'}
            style={({ pressed }) => [styles.collapseBtn, pressed && styles.pressed]}>
            <Text style={styles.textAction}>{open ? 'Done' : 'Edit'}</Text>
          </Pressable>
        ) : null
      }>
      {open ? (
        <>
          <Row label="Preset">
            <OptionGrid
              columns={desktop ? 4 : 2}
              options={GOAL_PRESETS.map((p) => ({ value: p.id, label: p.name }))}
              isActive={(id) => activePreset?.id === id}
              onPress={(id) => {
                const preset = GOAL_PRESETS.find((p) => p.id === id);
                if (preset) onChange(preset.goals);
              }}
            />
          </Row>
          <View style={styles.goalFields}>
            {fieldRows.map((row, i) => (
              <View key={i} style={styles.pair}>
                {row.map((f) => (
                  <View key={f.key} style={styles.pairCol}>
                    <GoalField
                      label={f.label}
                      unit={f.unit}
                      value={goals[f.key]}
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      desktop={desktop}
                      onChange={(n) => onChange({ ...goals, [f.key]: n })}
                    />
                  </View>
                ))}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </GenerateCard>
  );
}

function StepButton({
  glyph,
  label,
  disabled,
  onPress,
}: {
  glyph: string;
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.stepBtn, disabled && styles.disabled, pressed && styles.pressed]}>
      <Text style={styles.stepGlyph}>{glyph}</Text>
    </Pressable>
  );
}

function GoalField({
  label,
  unit,
  value,
  onChange,
  min,
  max,
  step,
  desktop,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step: number;
  desktop: boolean;
}) {
  const webRange = desktop && Platform.OS === 'web';
  return (
    <View style={styles.goalField}>
      <View style={styles.goalHead}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.goalValue}>
          {value} <Text style={styles.goalUnit}>{unit}</Text>
        </Text>
      </View>
      {webRange ? (
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ width: '100%', accentColor: colors.accent }}
        />
      ) : (
        <View style={styles.goalStepper}>
          <StepButton glyph="−" label={`Less ${label.toLowerCase()}`} onPress={() => onChange(Math.max(min, value - step))} />
          <TextInput
            value={String(value)}
            onChangeText={(t) => onChange(Number(t.replace(/[^0-9]/g, '')) || min)}
            keyboardType="numeric"
            accessibilityLabel={label}
            style={styles.goalInput}
          />
          <StepButton glyph="+" label={`More ${label.toLowerCase()}`} onPress={() => onChange(Math.min(max, value + step))} />
        </View>
      )}
    </View>
  );
}

const TILE_HEIGHT = 40;

const styles = StyleSheet.create({
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  cardHeadCopy: { flex: 1, minWidth: 0, gap: 2 },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  row: { gap: 8, minWidth: 0 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  hint: { color: colors.textDim, fontSize: 12, lineHeight: 16 },
  textAction: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  collapseBtn: { paddingVertical: 2 },
  pair: { flexDirection: 'row', gap: 12, width: '100%' },
  pairCol: { flex: 1, minWidth: 0 },
  grid: { gap: 6, width: '100%' },
  gridRow: { flexDirection: 'row', gap: 6, width: '100%' },
  tile: {
    flex: 1,
    minWidth: 0,
    height: TILE_HEIGHT,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tileSpacer: { flex: 1, minWidth: 0 },
  tileOn: { borderColor: colors.accentMuted, backgroundColor: colors.accentSoft },
  tileLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  tileLabelOn: { color: colors.accent },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.35 },
  stepper: {
    flex: 1,
    minWidth: 0,
    height: TILE_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    paddingHorizontal: 2,
  },
  stepperValue: { color: colors.text, fontSize: 15, fontWeight: '800', minWidth: 24, textAlign: 'center' },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepGlyph: { color: colors.text, fontSize: 18, fontWeight: '700', lineHeight: 22 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    width: '100%',
    backgroundColor: colors.bgElevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
  },
  inputPrefix: { color: colors.textDim, fontSize: 15, fontWeight: '600', marginRight: 6 },
  input: { flex: 1, minWidth: 0, height: '100%', color: colors.text, fontSize: 16 },
  goalFields: { gap: 14 },
  goalField: { gap: 6, minWidth: 0 },
  goalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  goalValue: { color: colors.text, fontSize: 14, fontWeight: '700' },
  goalUnit: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  goalStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    minWidth: 0,
    height: TILE_HEIGHT + 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    paddingHorizontal: 2,
  },
  goalInput: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
});
