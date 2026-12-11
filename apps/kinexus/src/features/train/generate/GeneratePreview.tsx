import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DAY_LABELS, DAYS, estimateWorkout, type Day } from '@kinexus/domain';

import type { PreviewDay } from '@/src/features/train/generate/types';
import { colors, radius, space } from '@/src/features/shell/theme';
import { TextAction, TrainButton } from '@/src/features/train/ui';

export type GeneratePreviewWorkoutRef = {
  id: string;
  name: string;
  durationMin: number | null;
  exerciseCount: number;
  /** Estimated from the saved exercises; matches the workout info sheet. */
  estimatedMin: number;
};

export function estimateMinutes(
  exercises: readonly { name: string; targetSets: number; supersetId?: string | null }[],
): number {
  return estimateWorkout(
    exercises.map((exercise) => ({
      name: exercise.name,
      targetSets: exercise.targetSets,
      supersetId: exercise.supersetId ?? null,
    })),
  ).minutes;
}

export function dayIsFilled(row: PreviewDay): boolean {
  return !row.restDay && (row.exercises.length > 0 || Boolean(row.workoutId));
}

/** Minutes for a preview day, using the same estimate as the workout info sheet. */
export function previewDayMinutes(row: PreviewDay, workouts: readonly GeneratePreviewWorkoutRef[]): number {
  if (row.restDay) return 0;
  if (row.exercises.length > 0) return estimateMinutes(row.exercises) || row.durationMin;
  const saved = row.workoutId ? workouts.find((item) => item.id === row.workoutId) : null;
  if (saved) return saved.estimatedMin || saved.durationMin || row.durationMin;
  return row.durationMin;
}

export function previewWorkoutLabel(
  row: PreviewDay,
  workouts: readonly GeneratePreviewWorkoutRef[],
): { name: string; summary: string } | null {
  if (!dayIsFilled(row)) return null;
  const saved = row.workoutId ? workouts.find((item) => item.id === row.workoutId) : null;
  const count = row.exercises.length > 0 ? row.exercises.length : (saved?.exerciseCount ?? 0);
  const minutes = previewDayMinutes(row, workouts);
  return {
    name: row.workoutName?.trim() || saved?.name || row.focus[0] || 'Workout',
    summary: `${count} exercise${count === 1 ? '' : 's'} · ~${minutes || '—'} min`,
  };
}

export function GeneratePreviewDays({
  preview,
  workouts,
  onViewDay,
  onOpenDayMenu,
  cardWidth,
}: {
  preview: PreviewDay[];
  workouts: readonly GeneratePreviewWorkoutRef[];
  onViewDay: (day: Day) => void;
  onOpenDayMenu: (day: Day) => void;
  cardWidth?: `${number}%` | number;
}) {
  return (
    <View style={[styles.grid, cardWidth ? styles.gridWrap : null]}>
      {DAYS.map((day) => {
        const row = preview.find((item) => item.day === day);
        if (!row) return null;
        const dayLabel = DAY_LABELS[day].slice(0, 3);
        if (row.restDay) {
          return (
            <View key={day} style={[styles.restRow, cardWidth ? { width: cardWidth } : null]}>
              <Text style={styles.cardDay}>{dayLabel}</Text>
              <Text style={styles.restLabel}>Rest</Text>
            </View>
          );
        }
        const focus = row.focus[0] ?? 'Train';
        const label = previewWorkoutLabel(row, workouts);
        const showFocus = label ? label.name.trim().toLowerCase() !== focus.trim().toLowerCase() : false;
        return (
          <View key={day} style={[styles.card, cardWidth ? { width: cardWidth } : null]}>
            <Pressable
              accessibilityRole="button"
              disabled={!label}
              onPress={() => onViewDay(day)}
              style={styles.cardBody}>
              <Text style={styles.cardDay} numberOfLines={1}>
                {showFocus ? `${dayLabel} · ${focus}` : dayLabel}
              </Text>
              <Text style={[styles.cardTitle, label ? styles.cardTitleLink : null]} numberOfLines={1}>
                {label ? label.name : focus}
              </Text>
              <Text style={styles.cardMeta} numberOfLines={1}>
                {label ? label.summary : 'Intent only'}
              </Text>
            </Pressable>
            <TextAction label="⋯" onPress={() => onOpenDayMenu(day)} />
          </View>
        );
      })}
    </View>
  );
}

export function GeneratePreviewApply({
  applying,
  onApply,
}: {
  applying: boolean;
  onApply: () => void;
}) {
  return <TrainButton label={applying ? 'Saving…' : 'Apply plan'} onPress={onApply} disabled={applying} fill />;
}

const styles = StyleSheet.create({
  grid: { gap: 10 },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.bgCard,
    padding: space.md,
  },
  cardBody: { flex: 1, gap: 2 },
  cardDay: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  cardTitleLink: { color: colors.accent },
  cardMeta: { color: colors.textDim, fontSize: 12, lineHeight: 16 },
  restRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 8,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
  },
  restLabel: { color: colors.textDim, fontSize: 13 },
});
