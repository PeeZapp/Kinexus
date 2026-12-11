import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { EFFORT_COLOR, EFFORT_LABEL, type EffortLevel } from '@kinexus/domain';

import { isExercisedbMediaUrl, nextExerciseMediaUrl } from '@/src/features/train/exercise-media';
import { instructionSteps } from '@/src/features/train/format';
import { colors, radius, space } from '@/src/features/shell/theme';

export function TrainPage({ children }: { children: ReactNode }) {
  return (
    <View style={styles.page}>
      <View style={styles.column}>{children}</View>
    </View>
  );
}

export function TrainButton({
  label,
  onPress,
  tone = 'accent',
  disabled = false,
  fill = false,
  compact = false,
  block = false,
}: {
  label: string;
  onPress: () => void;
  tone?: 'accent' | 'ghost' | 'danger';
  disabled?: boolean;
  fill?: boolean;
  compact?: boolean;
  /** Full width without growing in height (for vertical stacks). */
  block?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        tone === 'ghost' && styles.buttonGhost,
        tone === 'danger' && styles.buttonDanger,
        fill && styles.fill,
        block && styles.block,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}>
      <Text
        style={[
          styles.buttonLabel,
          compact && styles.buttonLabelCompact,
          tone === 'ghost' && styles.buttonLabelGhost,
          tone === 'danger' && styles.buttonLabelDanger,
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function TextAction({
  label,
  onPress,
  tone = 'muted',
}: {
  label: string;
  onPress: () => void;
  tone?: 'muted' | 'danger' | 'accent';
}) {
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" style={styles.textAction}>
      <Text
        style={[
          styles.textActionLabel,
          tone === 'danger' && styles.textActionDanger,
          tone === 'accent' && styles.textActionAccent,
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Choice({
  label,
  active,
  onPress,
  block = false,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
  block?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.choice, block && styles.choiceBlock, active && styles.choiceActive]}>
      <Text style={[styles.choiceLabel, active && styles.choiceLabelActive]}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  compact = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  compact?: boolean;
}) {
  return (
    <View style={[styles.segment, compact && styles.segmentCompact]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[styles.segmentItem, compact && styles.segmentItemCompact, active && styles.segmentItemOn]}>
            <Text style={[styles.segmentLabel, compact && styles.segmentLabelCompact, active && styles.segmentLabelOn]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function VisibilityPicker<T extends string>({
  value,
  options,
  onChange,
  editable = true,
}: {
  value: T;
  options: { value: T; label: string; icon: string }[];
  onChange: (value: T) => void;
  editable?: boolean;
}) {
  return (
    <View style={styles.visibilityGrid}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            disabled={!editable}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled: !editable }}
            accessibilityLabel={option.label}
            style={[styles.visibilityTile, active && styles.visibilityTileOn, !editable && styles.disabled]}>
            <Text style={[styles.visibilityLabel, active && styles.visibilityLabelOn]} numberOfLines={2}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({
  value,
  onChangeText,
  placeholder,
  keyboard,
  title = false,
  fill = false,
  compact = false,
  editable = true,
  inputRef,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboard?: 'default' | 'numeric';
  title?: boolean;
  fill?: boolean;
  compact?: boolean;
  editable?: boolean;
  inputRef?: Ref<TextInput>;
}) {
  return (
    <TextInput
      ref={inputRef}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textDim}
      keyboardType={keyboard === 'numeric' ? 'decimal-pad' : 'default'}
      editable={editable}
      style={[styles.field, fill && styles.fieldFill, compact && styles.fieldCompact, title && styles.fieldTitle, !editable && styles.fieldLocked]}
    />
  );
}

export function SearchField({
  value,
  onChangeText,
  placeholder = 'Search',
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textDim}
      autoCapitalize="none"
      autoCorrect={false}
      clearButtonMode="while-editing"
      style={styles.search}
    />
  );
}

export function Pill({ label }: { label: string }) {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillLabel}>{label}</Text>
    </View>
  );
}

export function Card({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  if (!onPress) return <View style={styles.card}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

export function ExerciseSteps({ instructions }: { instructions: string[] }) {
  const steps = instructionSteps(instructions);
  if (steps.length === 0) return null;
  return (
    <View style={styles.steps}>
      {steps.map((step, index) => (
        <View key={`${index}-${step.slice(0, 24)}`} style={styles.step}>
          <View style={styles.stepNo}>
            <Text style={styles.stepNoLabel}>{index + 1}</Text>
          </View>
          <Text style={styles.stepText}>{step}</Text>
        </View>
      ))}
    </View>
  );
}

export function MediaFrame({ uri, name }: { uri: string; name?: string }) {
  return <ResilientMediaFrame urls={[uri]} name={name} />;
}

function ResilientMediaFrame({ urls, name }: { urls: string[]; name?: string }) {
  const [uri, setUri] = useState<string | null>(urls[0] ?? null);
  const failedRef = useRef<string[]>([]);
  const busyRef = useRef(false);
  const urlsKey = urls.join('\0');

  useEffect(() => {
    failedRef.current = [];
    busyRef.current = false;
    setUri(urls[0] ?? null);
  }, [urlsKey, name, urls]);

  if (!uri) return null;

  return (
    <View style={styles.media}>
      <Image
        source={{ uri }}
        style={styles.mediaImage}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        onError={() => {
          if (busyRef.current) return;
          busyRef.current = true;
          const failed = [...failedRef.current, uri];
          failedRef.current = failed;
          void nextExerciseMediaUrl({ urls, name, failed }).then((next) => {
            setUri(next);
            busyRef.current = false;
          });
        }}
      />
    </View>
  );
}

export function MediaGallery({ urls, name }: { urls: string[]; name?: string }) {
  const clean = [...new Set(urls.map((url) => url.trim()).filter(Boolean))];
  if (clean.length === 0) return null;

  const resolveByName = Boolean(name) && clean.some(isExercisedbMediaUrl);
  if (clean.length === 1 || resolveByName) {
    return <ResilientMediaFrame urls={clean} name={name} />;
  }

  return <MediaPair urls={clean} />;
}

function MediaPair({ urls }: { urls: string[] }) {
  const [visible, setVisible] = useState(urls);
  const urlsKey = urls.join('\0');

  useEffect(() => {
    setVisible(urls);
  }, [urlsKey, urls]);

  if (visible.length === 0) return null;
  if (visible.length === 1) return <ResilientMediaFrame urls={visible} />;

  return (
    <View style={styles.mediaPair}>
      {visible.map((uri, index) => (
        <View key={uri} style={styles.mediaPairItem}>
          <Image
            source={{ uri }}
            style={styles.mediaImage}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            onError={() => setVisible((current) => current.filter((item) => item !== uri))}
          />
          <View style={styles.mediaIndex}>
            <Text style={styles.mediaIndexLabel}>{index + 1}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function Check({ on, onPress }: { on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={on ? 'Completed set' : 'Mark set complete'}
      hitSlop={6}
      style={[styles.check, on && styles.checkOn]}>
      <Text style={[styles.checkMark, on && styles.checkMarkOn]}>{on ? '✓' : ''}</Text>
    </Pressable>
  );
}

export function Toggle({
  label,
  on,
  onPress,
  disabled = false,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.toggle, on && styles.toggleOn, disabled && styles.disabled]}>
      <View style={[styles.toggleKnob, on && styles.toggleKnobOn]} />
      <Text style={[styles.toggleLabel, on && styles.toggleLabelOn]}>{label}</Text>
    </Pressable>
  );
}

export function NoteLine({
  label,
  value,
  editable,
  maxLength = 160,
  expandable = true,
  onSave,
}: {
  label: string;
  value: string;
  editable: boolean;
  maxLength?: number;
  /** False inside a pressable card/row: clamp to 2 lines with no More/Less button (no nested buttons on web). */
  expandable?: boolean;
  onSave: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [expanded, setExpanded] = useState(false);
  const [lines, setLines] = useState(1);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [editing, value]);

  if (!value && !editable) return null;

  const long = value.includes('\n') || value.length > 72;
  const canCollapse = expandable && (long || lines > 2);
  const clamp = !expandable || (canCollapse && !expanded);

  if (editing) {
    return (
      <View style={styles.noteEdit}>
        <TextInput
          value={draft}
          onChangeText={(text) => setDraft(text.slice(0, maxLength))}
          placeholder={label}
          placeholderTextColor={colors.textDim}
          style={styles.noteInput}
          multiline
          textAlignVertical="top"
          autoFocus
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Save ${label}`}
          onPress={() => {
            onSave(draft.trim().slice(0, maxLength));
            setEditing(false);
            setExpanded(false);
          }}
          style={styles.noteIcon}>
          <Text style={styles.noteSave}>✓</Text>
        </Pressable>
      </View>
    );
  }

  if (!value) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${label}`}
        onPress={() => {
          setDraft('');
          setEditing(true);
        }}
        style={styles.noteAdd}>
        <Text style={styles.notePencil}>✎</Text>
        <Text style={styles.noteAddLabel}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.noteSaved}>
      <Text style={styles.noteKind}>{label}</Text>
      <View style={styles.noteCopy}>
        <Text
          style={[styles.noteText, styles.noteMeasure]}
          pointerEvents="none"
          onTextLayout={(event) => {
            const count = event.nativeEvent.lines.length;
            setLines((current) => (current === count ? current : count));
          }}>
          {value}
        </Text>
        <Text style={styles.noteText} numberOfLines={clamp ? 2 : undefined}>
          {value}
        </Text>
        {canCollapse && !expanded ? (
          <TextAction label="More" tone="accent" onPress={() => setExpanded(true)} />
        ) : null}
        {canCollapse && expanded ? <TextAction label="Less" onPress={() => setExpanded(false)} /> : null}
      </View>
      {editable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Edit ${label}`}
          onPress={() => {
            setDraft(value);
            setEditing(true);
          }}
          hitSlop={6}
          style={styles.noteIcon}>
          <Text style={styles.notePencil}>✎</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Badge({ label }: { label: string }) {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeLabel}>{label}</Text>
    </View>
  );
}

export function EffortBadge({ effort }: { effort: EffortLevel }) {
  const color = EFFORT_COLOR[effort];
  return (
    <View style={[styles.effortBadge, { backgroundColor: `${color}22` }]}>
      <Text style={[styles.effortBadgeLabel, { color }]}>{EFFORT_LABEL[effort]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.sm },
  column: { flex: 1, width: '100%', gap: space.sm },
  button: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radius.md,
    minHeight: 44,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: { minHeight: 40, paddingHorizontal: 10 },
  block: { alignSelf: 'stretch' },
  buttonGhost: { backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border },
  buttonDanger: { backgroundColor: 'transparent' },
  buttonLabel: { color: colors.bg, fontWeight: '700', fontSize: 15 },
  buttonLabelCompact: { fontSize: 13 },
  buttonLabelGhost: { color: colors.text },
  buttonLabelDanger: { color: colors.danger },
  fill: { alignSelf: 'stretch', flexGrow: 1, flexBasis: 0, minWidth: 64 },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.4 },
  textAction: { minHeight: 32, justifyContent: 'center' },
  textActionLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  textActionDanger: { color: colors.danger },
  textActionAccent: { color: colors.accent },
  choice: {
    backgroundColor: colors.bgCard,
    borderRadius: 999,
    paddingHorizontal: 12,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  choiceBlock: { alignSelf: 'stretch', borderRadius: radius.md, minHeight: 44, alignItems: 'flex-start', paddingHorizontal: 14 },
  choiceActive: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  choiceLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  choiceLabelActive: { color: colors.text },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
    gap: 3,
  },
  segmentCompact: { padding: 2, gap: 2 },
  segmentItem: {
    flex: 1,
    minHeight: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentItemCompact: { minHeight: 30, paddingHorizontal: 6 },
  segmentItemOn: { backgroundColor: colors.accentSoft },
  segmentLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  segmentLabelCompact: { fontSize: 12 },
  segmentLabelOn: { color: colors.accent },
  field: {
    backgroundColor: colors.bgCard,
    color: colors.text,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    minHeight: 44,
    minWidth: 64,
    fontSize: 16,
  },
  fieldFill: { flex: 1, minWidth: 0 },
  fieldCompact: { width: 72, minWidth: 72, maxWidth: 72, textAlign: 'center', flexGrow: 0 },
  fieldLocked: { opacity: 0.7 },
  fieldTitle: {
    fontSize: 22,
    fontWeight: '700',
    minHeight: 52,
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingHorizontal: 0,
  },
  search: {
    backgroundColor: colors.bgCard,
    color: colors.text,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    minHeight: 44,
    fontSize: 16,
  },
  pill: {
    backgroundColor: colors.bgHover,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillLabel: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },
  steps: { gap: 14 },
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  stepNo: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNoLabel: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  stepText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 22 },
  media: {
    height: 240,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mediaPair: { flexDirection: 'row', gap: 8 },
  mediaPairItem: {
    flex: 1,
    height: 220,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  mediaIndex: {
    position: 'absolute',
    top: 8,
    left: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaIndexLabel: { color: colors.accent, fontSize: 12, fontWeight: '700' },
  mediaImage: { width: '100%', height: '100%' },
  check: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  checkOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkMark: { fontSize: 16, fontWeight: '700', color: 'transparent' },
  checkMarkOn: { color: colors.bg },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  toggleOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  toggleKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  toggleKnobOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  toggleLabel: { flex: 1, color: colors.textMuted, fontSize: 15, fontWeight: '600' },
  toggleLabelOn: { color: colors.accent },
  badge: {
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeLabel: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  effortBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  effortBadgeLabel: { fontSize: 11, fontWeight: '800' },
  noteEdit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  noteInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 72,
    maxHeight: 160,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    color: colors.text,
    fontSize: 14,
    lineHeight: 18,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  noteSaved: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  noteKind: { color: colors.textDim, fontSize: 11, fontWeight: '700', paddingTop: 2, width: 36 },
  noteCopy: { flex: 1, minWidth: 0, position: 'relative', gap: 4 },
  noteText: { color: colors.text, fontSize: 14, lineHeight: 18 },
  noteMeasure: { position: 'absolute', opacity: 0, left: 0, right: 0 },
  noteAdd: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  noteAddLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  noteIcon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  notePencil: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  noteSave: { color: colors.accent, fontSize: 16, fontWeight: '800' },
  visibilityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  visibilityTile: {
    flexGrow: 1,
    flexBasis: '46%',
    maxWidth: '48.5%',
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 12,
  },
  visibilityTileOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  visibilityLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  visibilityLabelOn: { color: colors.accent },
});
