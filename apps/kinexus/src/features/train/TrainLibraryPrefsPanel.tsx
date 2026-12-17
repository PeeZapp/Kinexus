import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  loadFavouriteExerciseIds,
  loadFavouriteWorkoutIds,
  loadGlobalWorkouts,
  loadHiddenExerciseIds,
  loadHiddenWorkoutIds,
  loadLibrary,
  loadYoursWorkouts,
  unfavouriteExercise,
  unfavouriteWorkout,
  unhideExercise,
  unhideWorkout,
  type LibraryExercise,
} from '@/src/features/train/api';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';

type NamedRow = { id: string; name: string };

export function TrainLibraryPrefsPanel() {
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const userId = user && !user.isDevBypass ? user.id : null;

  const [favouriteExerciseIds, setFavouriteExerciseIds] = useState<string[]>([]);
  const [favouriteWorkoutIds, setFavouriteWorkoutIds] = useState<string[]>([]);
  const [hiddenExerciseIds, setHiddenExerciseIds] = useState<string[]>([]);
  const [hiddenWorkoutIds, setHiddenWorkoutIds] = useState<string[]>([]);
  const [exercisesById, setExercisesById] = useState<Map<string, LibraryExercise>>(new Map());
  const [workoutsById, setWorkoutsById] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const [library, exerciseFavourites, workoutFavourites, hiddenExercises, hiddenWorkouts, yours, globals] =
      await Promise.all([
        loadLibrary(),
        loadFavouriteExerciseIds(userId),
        loadFavouriteWorkoutIds(userId),
        loadHiddenExerciseIds(userId),
        loadHiddenWorkoutIds(userId),
        activeHousehold ? loadYoursWorkouts(activeHousehold.id) : Promise.resolve([]),
        loadGlobalWorkouts(userId),
      ]);
    setExercisesById(new Map(library.map((row) => [row.id, row])));
    const names = new Map<string, string>();
    for (const row of yours) names.set(row.id, row.name);
    for (const row of globals) names.set(row.id, row.name);
    setWorkoutsById(names);
    setFavouriteExerciseIds(exerciseFavourites);
    setFavouriteWorkoutIds(workoutFavourites);
    setHiddenExerciseIds(hiddenExercises);
    setHiddenWorkoutIds(hiddenWorkouts);
  }, [activeHousehold, userId]);

  useEffect(() => {
    if (!userId) {
      setReady(true);
      return;
    }
    let cancelled = false;
    refresh()
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load library prefs');
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [refresh, userId]);

  const favouriteExercises = useMemo(
    () =>
      favouriteExerciseIds
        .map((id) => ({ id, name: exercisesById.get(id)?.name ?? 'Exercise' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [exercisesById, favouriteExerciseIds],
  );

  const favouriteWorkouts = useMemo(
    () =>
      favouriteWorkoutIds
        .map((id) => ({ id, name: workoutsById.get(id) ?? 'Workout' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [favouriteWorkoutIds, workoutsById],
  );

  const hiddenExercises = useMemo(
    () =>
      hiddenExerciseIds
        .map((id) => ({ id, name: exercisesById.get(id)?.name ?? 'Exercise' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [exercisesById, hiddenExerciseIds],
  );

  const hiddenWorkouts = useMemo(
    () =>
      hiddenWorkoutIds
        .map((id) => ({ id, name: workoutsById.get(id) ?? 'Workout' }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [hiddenWorkoutIds, workoutsById],
  );

  if (!userId || !ready) return null;

  async function removeFavouriteExercise(row: NamedRow) {
    if (!userId) return;
    setFavouriteExerciseIds((current) => current.filter((id) => id !== row.id));
    try {
      await unfavouriteExercise({ exerciseId: row.id, userId });
    } catch (err: unknown) {
      setFavouriteExerciseIds((current) => [...current, row.id]);
      setError(err instanceof Error ? err.message : 'Could not update favourite');
    }
  }

  async function removeFavouriteWorkout(row: NamedRow) {
    if (!userId) return;
    setFavouriteWorkoutIds((current) => current.filter((id) => id !== row.id));
    try {
      await unfavouriteWorkout({ workoutId: row.id, userId });
    } catch (err: unknown) {
      setFavouriteWorkoutIds((current) => [...current, row.id]);
      setError(err instanceof Error ? err.message : 'Could not update favourite');
    }
  }

  async function showExercise(row: NamedRow) {
    if (!userId) return;
    setHiddenExerciseIds((current) => current.filter((id) => id !== row.id));
    try {
      await unhideExercise({ exerciseId: row.id, userId });
    } catch (err: unknown) {
      setHiddenExerciseIds((current) => [...current, row.id]);
      setError(err instanceof Error ? err.message : 'Could not unhide exercise');
    }
  }

  async function showWorkout(row: NamedRow) {
    if (!userId) return;
    setHiddenWorkoutIds((current) => current.filter((id) => id !== row.id));
    try {
      await unhideWorkout({ workoutId: row.id, userId });
    } catch (err: unknown) {
      setHiddenWorkoutIds((current) => [...current, row.id]);
      setError(err instanceof Error ? err.message : 'Could not unhide workout');
    }
  }

  const empty =
    favouriteExercises.length === 0 &&
    favouriteWorkouts.length === 0 &&
    hiddenExercises.length === 0 &&
    hiddenWorkouts.length === 0;

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Library</Text>
      {empty ? <Text style={styles.empty}>No favourites or hidden items</Text> : null}

      <PrefSection
        title="Favourite exercises"
        rows={favouriteExercises}
        action="Remove"
        onAction={removeFavouriteExercise}
      />
      <PrefSection
        title="Favourite workouts"
        rows={favouriteWorkouts}
        action="Remove"
        onAction={removeFavouriteWorkout}
      />
      <PrefSection title="Hidden exercises" rows={hiddenExercises} action="Show" onAction={showExercise} />
      <PrefSection title="Hidden workouts" rows={hiddenWorkouts} action="Show" onAction={showWorkout} />

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function PrefSection({
  title,
  rows,
  action,
  onAction,
}: {
  title: string;
  rows: NamedRow[];
  action: string;
  onAction: (row: NamedRow) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.label}>
        {title} · {rows.length}
      </Text>
      {rows.map((row) => (
        <View key={row.id} style={styles.row}>
          <Text style={styles.name} numberOfLines={1}>
            {row.name}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => onAction(row)}
            style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}>
            <Text style={styles.actionLabel}>{action}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    borderRadius: radius.lg,
    padding: space.md,
  },
  heading: { color: colors.text, fontSize: 16, fontWeight: '700' },
  empty: { color: colors.textMuted, fontSize: 13 },
  section: { gap: 8 },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.bgHover,
    paddingHorizontal: 12,
  },
  name: { flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' },
  action: { paddingVertical: 8, paddingHorizontal: 4 },
  actionPressed: { opacity: 0.7 },
  actionLabel: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 13 },
});
