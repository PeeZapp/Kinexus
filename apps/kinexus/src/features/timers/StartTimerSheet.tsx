import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatStepDuration } from '@kinexus/domain';

import { Btn } from '@/src/features/household/ui';
import { Sheet } from '@/src/features/meals/meals-kit';
import { useCookTimers } from '@/src/features/timers/cook-timer-context';
import { primeTimerAudio } from '@/src/features/timers/play-timer-alert';
import { colors, radius, space } from '@/src/features/shell/theme';

export type StartTimerDraft = {
  seconds: number;
  label: string;
  matchedText?: string;
};

function UnitStepper({
  value,
  unit,
  onChange,
  max,
}: {
  value: number;
  unit: string;
  onChange: (next: number) => void;
  max: number;
}) {
  return (
    <View style={styles.unit}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${unit}`}
        onPress={() => onChange(Math.min(max, value + 1))}
        style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
        <Text style={styles.stepLabel}>+</Text>
      </Pressable>
      <Text style={styles.unitValue} accessibilityLabel={`${value} ${unit}`}>
        {String(value).padStart(2, '0')}
      </Text>
      <Text style={styles.unitName}>{unit}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${unit}`}
        onPress={() => onChange(Math.max(0, value - 1))}
        style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
        <Text style={styles.stepLabel}>−</Text>
      </Pressable>
    </View>
  );
}

export function StartTimerSheet({
  draft,
  onClose,
}: {
  draft: StartTimerDraft | null;
  onClose: () => void;
}) {
  const { start } = useCookTimers();
  const [seconds, setSeconds] = useState(60);

  useEffect(() => {
    if (!draft) return;
    setSeconds(Math.max(1, Math.floor(draft.seconds)));
    primeTimerAudio();
  }, [draft]);

  const visible = Boolean(draft);
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;

  function setMinutes(nextMins: number) {
    setSeconds(Math.max(1, nextMins * 60 + secs));
  }

  function setSecs(nextSecs: number) {
    const clamped = Math.max(0, Math.min(59, nextSecs));
    const next = mins * 60 + clamped;
    setSeconds(Math.max(1, next));
  }

  return (
    <Sheet visible={visible} title="Timer" onClose={onClose}>
      {draft ? (
        <View style={styles.body}>
          <Text style={styles.label} numberOfLines={2}>
            {draft.label}
          </Text>
          {draft.matchedText ? <Text style={styles.matched}>{draft.matchedText}</Text> : null}

          <View style={styles.clockRow}>
            <UnitStepper value={mins} unit="min" max={180} onChange={setMinutes} />
            <Text style={styles.colon}>:</Text>
            <UnitStepper value={secs} unit="sec" max={59} onChange={setSecs} />
          </View>

          <Text style={styles.clockHint}>{formatStepDuration(seconds)}</Text>

          <View style={styles.quick}>
            {[
              { label: '−30 sec', delta: -30 },
              { label: '+30 sec', delta: 30 },
              { label: '+1 min', delta: 60 },
              { label: '+5 min', delta: 300 },
            ].map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                onPress={() => setSeconds((current) => Math.max(1, current + item.delta))}
                style={({ pressed }) => [styles.quickBtn, pressed && styles.pressed]}>
                <Text style={styles.quickLabel}>{item.label}</Text>
              </Pressable>
            ))}
          </View>

          <Btn
            label="Start"
            onPress={() => {
              start({ seconds, label: draft.label });
              onClose();
            }}
          />
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingBottom: space.lg },
  label: { color: colors.text, fontSize: 17, fontWeight: '700' },
  matched: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  clockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    paddingVertical: space.sm,
  },
  colon: {
    color: colors.textMuted,
    fontSize: 36,
    fontWeight: '700',
    paddingBottom: 22,
  },
  unit: { alignItems: 'center', gap: 8, minWidth: 88 },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: { color: colors.text, fontSize: 26, fontWeight: '700', lineHeight: 30 },
  unitValue: {
    color: colors.text,
    fontSize: 44,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
    lineHeight: 48,
  },
  unitName: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  clockHint: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  quickBtn: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  quickLabel: { color: colors.text, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.85 },
});
