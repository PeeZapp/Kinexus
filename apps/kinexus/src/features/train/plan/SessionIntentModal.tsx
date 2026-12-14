import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { Day } from '@kinexus/domain';

import { OptionTiles } from '@/src/features/household/option-tiles';
import { AppModal } from '@/src/features/shell/AppModal';
import { colors, radius, space } from '@/src/features/shell/theme';
import { Field } from '@/src/features/train/ui';
import { useExperienceMode } from '@/src/lib/experience-mode';

const DURATION_OPTIONS = [20, 30, 40, 45, 60, 90] as const;

export type SessionIntentDraft = {
  /** Existing day id when editing; null when creating. */
  dayId: string | null;
  day: Day;
  dayLabel: string;
  focusLabel: string;
  durationMin: number;
  title: string;
  notes: string;
};

export type SessionIntentAction = 'add' | 'pick' | 'build';

export function SessionIntentModal({
  visible,
  draft,
  busy,
  onClose,
  onChangeType,
  onSubmit,
}: {
  visible: boolean;
  draft: SessionIntentDraft | null;
  busy?: boolean;
  onClose: () => void;
  onChangeType: () => void;
  onSubmit: (action: SessionIntentAction, next: SessionIntentDraft) => void;
}) {
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const [durationMin, setDurationMin] = useState(40);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!visible || !draft) return;
    setDurationMin(draft.durationMin);
    setTitle(draft.title);
    setNotes(draft.notes);
  }, [visible, draft]);

  if (!draft) return null;

  const lengths = (DURATION_OPTIONS as readonly number[]).includes(durationMin)
    ? [...DURATION_OPTIONS]
    : [...DURATION_OPTIONS, durationMin].sort((a, b) => a - b);

  function currentDraft(): SessionIntentDraft {
    return {
      ...draft!,
      durationMin,
      title,
      notes,
    };
  }

  return (
    <AppModal visible={visible} transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable
          onPress={() => undefined}
          accessibilityViewIsModal
          style={[styles.card, desktop ? styles.cardDesktop : styles.cardMobile]}>
          <View style={styles.head}>
            <Text style={styles.title}>{draft.dayLabel}</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={styles.close}>Close</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change session type"
              disabled={busy}
              onPress={onChangeType}
              style={({ pressed }) => [styles.typeRow, pressed && styles.typeRowPressed]}>
              <Text style={styles.typeLabel}>{draft.focusLabel}</Text>
              <Text style={styles.typeAction}>Type</Text>
            </Pressable>

            <OptionTiles
              label="Duration"
              rows={lengths.map((value) => ({
                key: String(value),
                label: `${value}m`,
                active: durationMin === value,
                onPress: busy ? undefined : () => setDurationMin(value),
              }))}
            />

            <View style={styles.fieldBlock}>
              <Text style={styles.sectionLabel}>Header</Text>
              <Field
                value={title}
                onChangeText={setTitle}
                placeholder={draft.focusLabel}
                title
                fill
                editable={!busy}
              />
            </View>

            <View style={styles.fieldBlock}>
              <Text style={styles.sectionLabel}>Notes</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Details TBD"
                placeholderTextColor={colors.textDim}
                editable={!busy}
                multiline
                textAlignVertical="top"
                style={styles.notes}
              />
            </View>

            <View style={styles.actions}>
              {(
                [
                  { key: 'add', label: 'Add', detail: 'Save for later' },
                  { key: 'pick', label: 'Pick', detail: 'From your library' },
                  { key: 'build', label: 'Build', detail: 'Remix or builder' },
                ] as const
              ).map((option) => (
                <Pressable
                  key={option.key}
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => onSubmit(option.key, currentDraft())}
                  style={({ pressed }) => [
                    styles.option,
                    pressed && styles.optionPressed,
                    busy && styles.optionDisabled,
                  ]}>
                  <Text style={styles.optionLabel}>{option.label}</Text>
                  <Text style={styles.optionDetail}>{option.detail}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 10, 14, 0.72)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  card: {
    width: '100%',
    backgroundColor: colors.bgElevated,
    borderColor: colors.border,
    borderWidth: 1,
    gap: space.md,
    padding: space.lg,
    maxHeight: '86%',
  },
  cardMobile: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingBottom: space.xl,
  },
  cardDesktop: {
    maxWidth: 420,
    marginBottom: 48,
    borderRadius: radius.xl,
    alignSelf: 'center',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  close: {
    color: colors.textMuted,
    fontSize: 14,
    fontWeight: '600',
  },
  scroll: { flexGrow: 0 },
  body: { gap: space.md, paddingBottom: 4 },
  typeRow: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  typeRowPressed: {
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
  },
  typeLabel: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    flex: 1,
  },
  typeAction: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  fieldBlock: { gap: 8 },
  sectionLabel: {
    color: colors.textDim,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  notes: {
    minHeight: 88,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgCard,
    color: colors.text,
    fontSize: 15,
    fontWeight: '500',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  actions: { gap: 10, paddingTop: 4 },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 4,
  },
  optionPressed: {
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
  },
  optionDisabled: { opacity: 0.55 },
  optionLabel: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  optionDetail: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '500',
  },
});
