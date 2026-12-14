import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { FinancesChrome } from '@/src/features/finances/FinancesShared';
import { Btn } from '@/src/features/household/ui';
import { formatLogDay, shiftIsoDate, todayIso } from '@/src/features/nutrition/dates';
import {
  useNutritionPerson,
  useSaveMood,
  useSaveSleep,
  useWellbeingWeek,
} from '@/src/features/nutrition/use-nutrition';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useHousehold } from '@/src/lib/household';

export const MOOD_FACES = ['😞', '🙁', '😐', '🙂', '😄'] as const;
const MOOD_LABELS = ['Low', 'Meh', 'Okay', 'Good', 'Great'] as const;

export function moodFace(score: number | null | undefined): string {
  if (!score) return '·';
  return MOOD_FACES[Math.max(1, Math.min(5, score)) - 1];
}

export function formatSleepHours(hours: number): string {
  const whole = Math.floor(hours);
  const mins = Math.round((hours - whole) * 60);
  return mins ? `${whole}h ${mins}m` : `${whole}h`;
}

const DEFAULT_HOURS = 7.5;

export function WellbeingScreen() {
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const [day, setDay] = useState(todayIso);
  const week = useWellbeingWeek(day);
  const saveSleep = useSaveSleep(day);
  const saveMood = useSaveMood(day);

  const sleep = week.sleepByDay[day];
  const mood = week.moodByDay[day];

  const [hours, setHours] = useState(DEFAULT_HOURS);
  const [quality, setQuality] = useState<number | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [sleepMsg, setSleepMsg] = useState<string | null>(null);
  const [moodMsg, setMoodMsg] = useState<string | null>(null);

  useEffect(() => {
    setHours(sleep?.hours ?? DEFAULT_HOURS);
    setQuality(sleep?.quality ?? null);
    setSleepMsg(null);
  }, [day, sleep?.hours, sleep?.quality]);

  useEffect(() => {
    setScore(mood?.score ?? null);
    setNote(mood?.note ?? '');
    setMoodMsg(null);
  }, [day, mood?.score, mood?.note]);

  if (!person) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>Link your profile to a household person</Text>
      </View>
    );
  }

  async function onSaveSleep() {
    setSleepMsg(null);
    try {
      await saveSleep.mutateAsync({ hours, quality });
      setSleepMsg('Saved');
    } catch (err) {
      setSleepMsg(err instanceof Error ? err.message : 'Could not save sleep');
    }
  }

  async function onSaveMood() {
    if (!score) return;
    setMoodMsg(null);
    try {
      await saveMood.mutateAsync({ score, note: note.trim() || null });
      setMoodMsg('Saved');
    } catch (err) {
      setMoodMsg(err instanceof Error ? err.message : 'Could not save mood');
    }
  }

  const logged = week.days.filter((d) => week.sleepByDay[d]);
  const avgSleep = logged.length
    ? logged.reduce((sum, d) => sum + (week.sleepByDay[d]?.hours ?? 0), 0) / logged.length
    : null;

  return (
    <FinancesChrome desktop={desktop} kicker={activeHousehold?.name ?? 'Family'} title="Wellbeing">
      <View style={styles.dayRow}>
        <Pressable
          onPress={() => setDay((d) => shiftIsoDate(d, -1))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Previous day">
          <Text style={styles.dayNav}>‹</Text>
        </Pressable>
        <View style={styles.dayMid}>
          <Text style={styles.dayLabel}>{formatLogDay(day)}</Text>
          {day !== todayIso() ? (
            <Pressable onPress={() => setDay(todayIso())} accessibilityRole="button">
              <Text style={styles.todayLink}>Today</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          onPress={() => setDay((d) => shiftIsoDate(d, 1))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Next day">
          <Text style={styles.dayNav}>›</Text>
        </Pressable>
      </View>

      <View style={[styles.cards, desktop && styles.cardsDesktop]}>
        <View style={[styles.panel, desktop && styles.panelHalf]}>
          <Text style={styles.panelTitle}>Sleep</Text>
          <View style={styles.stepper}>
            <StepBtn label="−" onPress={() => setHours((h) => Math.max(0, h - 0.5))} a11y="Less sleep" />
            <Text style={styles.bigValue}>{formatSleepHours(hours)}</Text>
            <StepBtn label="+" onPress={() => setHours((h) => Math.min(24, h + 0.5))} a11y="More sleep" />
          </View>
          <View style={styles.dots} accessibilityRole="radiogroup" accessibilityLabel="Sleep quality">
            {[1, 2, 3, 4, 5].map((n) => {
              const on = quality != null && n <= quality;
              return (
                <Pressable
                  key={n}
                  onPress={() => setQuality(quality === n ? null : n)}
                  hitSlop={6}
                  accessibilityRole="radio"
                  accessibilityLabel={`Quality ${n} of 5`}
                  accessibilityState={{ selected: quality === n }}
                  style={[styles.dot, on && styles.dotOn]}
                />
              );
            })}
          </View>
          <Btn label="Save" onPress={() => void onSaveSleep()} busy={saveSleep.isPending} />
          <Status message={sleepMsg} />
        </View>

        <View style={[styles.panel, desktop && styles.panelHalf]}>
          <Text style={styles.panelTitle}>Mood</Text>
          <View style={styles.faces} accessibilityRole="radiogroup" accessibilityLabel="Mood">
            {MOOD_FACES.map((face, index) => {
              const n = index + 1;
              const active = score === n;
              return (
                <Pressable
                  key={face}
                  onPress={() => setScore(n)}
                  accessibilityRole="radio"
                  accessibilityLabel={MOOD_LABELS[index]}
                  accessibilityState={{ selected: active }}
                  style={[styles.face, active && styles.faceActive]}>
                  <Text style={styles.faceText}>{face}</Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Note"
            placeholderTextColor={colors.textDim}
            maxLength={280}
            style={styles.input}
            accessibilityLabel="Mood note"
          />
          <Btn
            label="Save"
            onPress={() => void onSaveMood()}
            busy={saveMood.isPending}
            disabled={!score}
          />
          <Status message={moodMsg} />
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHead}>
          <Text style={styles.panelTitle}>7 days</Text>
          {avgSleep != null ? (
            <Text style={styles.panelMeta}>avg {formatSleepHours(Math.round(avgSleep * 4) / 4)}</Text>
          ) : null}
        </View>
        <View style={styles.strip}>
          {week.days.map((d) => {
            const s = week.sleepByDay[d];
            const m = week.moodByDay[d];
            const selected = d === day;
            const fill = s ? Math.min(1, s.hours / 10) : 0;
            return (
              <Pressable
                key={d}
                onPress={() => setDay(d)}
                style={[styles.col, selected && styles.colActive]}
                accessibilityRole="button"
                accessibilityLabel={`${formatLogDay(d)}${s ? `, ${formatSleepHours(s.hours)} sleep` : ''}`}>
                <Text style={styles.colFace}>{moodFace(m?.score)}</Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { height: `${fill * 100}%` }]} />
                </View>
                <Text style={styles.colHours}>{s ? `${Math.round(s.hours * 10) / 10}` : '–'}</Text>
                <Text style={styles.colDay}>{formatLogDay(d).slice(0, 2)}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </FinancesChrome>
  );
}

function StepBtn({ label, onPress, a11y }: { label: string; onPress: () => void; a11y: string }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={a11y}>
      <Text style={styles.stepBtnText}>{label}</Text>
    </Pressable>
  );
}

function Status({ message }: { message: string | null }) {
  if (!message) return null;
  return <Text style={message === 'Saved' ? styles.ok : styles.error}>{message}</Text>;
}

const styles = StyleSheet.create({
  empty: { flex: 1, padding: space.lg, justifyContent: 'center' },
  emptyTitle: { color: colors.text, fontSize: 17, fontWeight: '800' },
  dayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  dayMid: { alignItems: 'center', gap: 4 },
  dayLabel: { color: colors.text, fontSize: 18, fontWeight: '800' },
  dayNav: { color: colors.accent, fontSize: 28, fontWeight: '700', paddingHorizontal: 8 },
  todayLink: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  cards: { gap: space.md },
  cardsDesktop: { flexDirection: 'row', alignItems: 'stretch' },
  panel: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    gap: 12,
  },
  panelHalf: { flex: 1 },
  panelHead: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  panelTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  panelMeta: { color: colors.textDim, fontSize: 12, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { color: colors.text, fontSize: 22, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  bigValue: { color: colors.text, fontSize: 32, fontWeight: '800' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 14, paddingVertical: 4 },
  dot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
  },
  dotOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  faces: { flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  face: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  faceText: { fontSize: 26 },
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
  strip: { flexDirection: 'row', gap: 6 },
  col: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  colActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  colFace: { fontSize: 18, color: colors.textDim },
  barTrack: {
    width: 10,
    height: 56,
    borderRadius: 999,
    backgroundColor: colors.bgHover,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  barFill: { width: '100%', backgroundColor: colors.accent, borderRadius: 999 },
  colHours: { color: colors.text, fontSize: 12, fontWeight: '700' },
  colDay: { color: colors.textDim, fontSize: 11, fontWeight: '700' },
  ok: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 13, fontWeight: '600' },
});
