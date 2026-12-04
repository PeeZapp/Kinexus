import { type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { colors, radius, space } from '@/src/features/shell/theme';

export function Title({ children, sub }: { children: string; sub?: string }) {
  return (
    <View style={ui.titleWrap}>
      <Text style={ui.title}>{children}</Text>
      {sub ? <Text style={ui.titleSub}>{sub}</Text> : null}
    </View>
  );
}

export function Label({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={ui.labelRow}>
      <Text style={ui.label}>{children}</Text>
      {right}
    </View>
  );
}

export function Tile({
  icon,
  label,
  on,
  onPress,
  row,
  radio,
}: {
  icon?: string;
  label: string;
  on: boolean;
  onPress: () => void;
  row?: boolean;
  radio?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={radio ? 'radio' : 'checkbox'}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [ui.tile, row && ui.tileRow, on && ui.tileOn, pressed && ui.pressed]}>
      {icon ? <Text style={[ui.tileIcon, row && ui.tileIconRow]}>{icon}</Text> : null}
      <Text style={[ui.tileLabel, row && ui.tileLabelRow]}>{label}</Text>
      {radio ? <View style={[ui.radio, on && ui.radioOn]}>{on ? <View style={ui.radioDot} /> : null}</View> : null}
    </Pressable>
  );
}

export function Tiles({ children, columns = 1 }: { children: ReactNode; columns?: 1 | 2 | 3 }) {
  return <View style={[ui.tiles, columns > 1 && ui.tilesGrid, columns === 2 && ui.cols2, columns === 3 && ui.cols3]}>{children}</View>;
}

export function Chip({ label, on, onPress, small }: { label: string; on?: boolean; onPress?: () => void; small?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [ui.chip, small && ui.chipSmall, on && ui.chipOn, pressed && ui.pressed]}>
      <Text style={[ui.chipLabel, small && ui.chipLabelSmall, on && ui.chipLabelOn]}>{label}</Text>
    </Pressable>
  );
}

export function Seg<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={ui.seg}>
      {options.map(([key, label]) => (
        <Pressable
          key={key}
          onPress={() => onChange(key)}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === key }}
          style={[ui.segBtn, value === key && ui.segBtnOn]}>
          <Text style={[ui.segLabel, value === key && ui.segLabelOn]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function MoneyInput({
  value,
  onChangeText,
  approx,
  width = 110,
  ...rest
}: Omit<TextInputProps, 'value' | 'onChangeText'> & {
  value: string;
  onChangeText: (value: string) => void;
  approx?: boolean;
  width?: number;
}) {
  return (
    <View style={[ui.money, { width }]}>
      <Text style={ui.moneySign}>{approx ? '≈ $' : '$'}</Text>
      <TextInput
        value={value}
        onChangeText={(text) => onChangeText(text.replace(/[^0-9.]/g, ''))}
        keyboardType="decimal-pad"
        inputMode="decimal"
        placeholder="0"
        placeholderTextColor={colors.textDim}
        style={ui.moneyInput}
        selectTextOnFocus
        {...rest}
      />
    </View>
  );
}

export function InlineInput(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.textDim} autoCorrect={false} {...props} style={[ui.inline, props.style]} />;
}

export function Check({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      style={[ui.check, on && ui.checkOn]}>
      {on ? <Text style={ui.checkTick}>✓</Text> : null}
    </Pressable>
  );
}

export function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [ui.add, pressed && ui.pressed]}>
      <Text style={ui.addLabel}>＋ {label}</Text>
    </Pressable>
  );
}

export function Primary({
  label,
  onPress,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [ui.primary, (disabled || busy) && ui.primaryOff, pressed && ui.pressed]}>
      {busy ? <ActivityIndicator color={colors.bg} /> : <Text style={ui.primaryLabel}>{label}</Text>}
    </Pressable>
  );
}

export function TextButton({ label, onPress, muted }: { label: string; onPress: () => void; muted?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={({ pressed }) => [ui.textBtn, pressed && ui.pressed]}>
      <Text style={[ui.textBtnLabel, muted && ui.textBtnMuted]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={ui.card}>{children}</View>;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shiftIso(iso: string, days: number, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1 + months, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(d ?? 1, last));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function dateLabel(iso: string, monthOnly = false): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  if (monthOnly) return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** ‹ Fri 12 Dec › — steps a day at a time, or a month at a time when only the month matters. */
export function DateStepper({ value, onChange, byMonth }: { value: string; onChange: (iso: string) => void; byMonth?: boolean }) {
  const step = (dir: 1 | -1) => onChange(byMonth ? shiftIso(value, 0, dir) : shiftIso(value, dir, 0));
  return (
    <View style={ui.stepper}>
      <Pressable onPress={() => step(-1)} hitSlop={6} style={ui.stepBtn} accessibilityLabel="Earlier">
        <Text style={ui.stepBtnLabel}>‹</Text>
      </Pressable>
      <Text style={ui.stepValue}>{dateLabel(value, byMonth)}</Text>
      <Pressable onPress={() => step(1)} hitSlop={6} style={ui.stepBtn} accessibilityLabel="Later">
        <Text style={ui.stepBtnLabel}>›</Text>
      </Pressable>
    </View>
  );
}

export function Counter({ value, onChange, min = 0, max = 12 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <View style={ui.stepper}>
      <Pressable onPress={() => onChange(Math.max(min, value - 1))} hitSlop={6} style={ui.stepBtn} accessibilityLabel="Fewer">
        <Text style={ui.stepBtnLabel}>−</Text>
      </Pressable>
      <Text style={[ui.stepValue, ui.counterValue]}>{value}</Text>
      <Pressable onPress={() => onChange(Math.min(max, value + 1))} hitSlop={6} style={ui.stepBtn} accessibilityLabel="More">
        <Text style={ui.stepBtnLabel}>+</Text>
      </Pressable>
    </View>
  );
}

export const ui = StyleSheet.create({
  pressed: { opacity: 0.75 },
  titleWrap: { marginBottom: space.md, gap: 4 },
  title: { color: colors.text, fontSize: 24, fontWeight: '700', letterSpacing: -0.3 },
  titleSub: { color: colors.textMuted, fontSize: 14 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.lg, marginBottom: space.sm },
  label: { color: colors.textMuted, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  tiles: { gap: space.sm },
  tilesGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  cols2: {},
  cols3: {},
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 88,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    justifyContent: 'flex-end',
    gap: space.xs,
  },
  tileRow: { flexBasis: 'auto', minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: space.md },
  tileOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  tileIcon: { fontSize: 26 },
  tileIconRow: { fontSize: 22, width: 30, textAlign: 'center' },
  tileLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  tileLabelRow: { flex: 1 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  chipSmall: { paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
  chipLabelSmall: { fontSize: 13 },
  chipLabelOn: { color: colors.accent },
  seg: { flexDirection: 'row', backgroundColor: colors.bg, borderRadius: radius.sm, padding: 3, borderWidth: 1, borderColor: colors.border },
  segBtn: { flex: 1, paddingVertical: 7, paddingHorizontal: space.sm, borderRadius: 6, alignItems: 'center' },
  segBtnOn: { backgroundColor: colors.bgHover },
  segLabel: { color: colors.textDim, fontSize: 13, fontWeight: '600' },
  segLabelOn: { color: colors.text },
  money: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingHorizontal: space.sm,
    height: 40,
  },
  moneySign: { color: colors.textDim, fontSize: 15, marginRight: 2 },
  moneyInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, fontWeight: '600', textAlign: 'right', paddingVertical: 0, fontVariant: ['tabular-nums'] },
  inline: {
    flex: 1,
    minWidth: 0,
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    paddingVertical: 4,
    paddingHorizontal: 0,
    borderBottomWidth: 1,
    borderBottomColor: 'transparent',
  },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkTick: { color: colors.bg, fontSize: 13, fontWeight: '900', lineHeight: 15 },
  add: {
    marginTop: space.md,
    paddingVertical: 14,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
    alignItems: 'center',
  },
  addLabel: { color: colors.textMuted, fontSize: 15, fontWeight: '600' },
  primary: { height: 52, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  primaryOff: { opacity: 0.4 },
  primaryLabel: { color: colors.bg, fontSize: 16, fontWeight: '700' },
  textBtn: { paddingVertical: space.sm, alignItems: 'center' },
  textBtnLabel: { color: colors.accent, fontSize: 15, fontWeight: '600' },
  textBtnMuted: { color: colors.textMuted },
  card: { backgroundColor: colors.bgCard, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    height: 40,
  },
  stepBtn: { width: 36, height: '100%', alignItems: 'center', justifyContent: 'center' },
  stepBtnLabel: { color: colors.accent, fontSize: 20, fontWeight: '700' },
  stepValue: { color: colors.text, fontSize: 14, fontWeight: '600', minWidth: 92, textAlign: 'center' },
  counterValue: { minWidth: 36, fontSize: 17 },
});
