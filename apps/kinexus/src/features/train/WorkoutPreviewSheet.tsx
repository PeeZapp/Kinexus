import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { estimateWorkout } from '@kinexus/domain';

import { Sheet } from '@/src/features/meals/meals-kit';
import { loadWorkoutById, type LibraryExercise, type WorkoutDraft } from '@/src/features/train/api';
import { ExerciseDetailBody, WorkoutDetailBody } from '@/src/features/train/WorkoutsScreen';
import { exerciseTitle } from '@/src/features/train/format';
import { TrainButton } from '@/src/features/train/ui';
import { ErrorBanner, LoadingState } from '@/src/features/shell/states';

type SelectedExercise = LibraryExercise | { name: string; note?: string; personalNote?: string };

/** Read-only workout preview (same as the Workouts tab) with Start / Edit at the bottom. */
export function WorkoutPreviewSheet({
  workoutId,
  library,
  busy,
  onClose,
  onStart,
  onEdit,
}: {
  workoutId: string | null;
  library: readonly LibraryExercise[];
  busy?: boolean;
  onClose: () => void;
  onStart: () => void;
  onEdit: () => void;
}) {
  const [workout, setWorkout] = useState<WorkoutDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedExercise, setSelectedExercise] = useState<SelectedExercise | null>(null);

  useEffect(() => {
    setWorkout(null);
    setError(null);
    setSelectedExercise(null);
    if (!workoutId) return;
    let cancelled = false;
    loadWorkoutById(workoutId)
      .then((row) => {
        if (cancelled) return;
        if (row) setWorkout(row);
        else setError('Workout not found');
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load workout');
      });
    return () => {
      cancelled = true;
    };
  }, [workoutId]);

  const libraryById = useMemo(() => new Map(library.map((exercise) => [exercise.id, exercise])), [library]);
  const plan = useMemo(
    () =>
      workout
        ? estimateWorkout(
            workout.exercises.map((exercise) => ({
              name: exercise.name,
              targetSets: exercise.targetSets,
              supersetId: exercise.supersetId,
            })),
          )
        : null,
    [workout],
  );

  return (
    <>
      <Sheet visible={workoutId !== null} title={workout?.name ?? ''} wide onClose={onClose}>
        {error ? (
          <ErrorBanner message={error} />
        ) : !workout ? (
          <LoadingState />
        ) : (
          <WorkoutDetailBody
            name={workout.name}
            description={null}
            minutes={plan?.minutes || workout.durationMin || 0}
            focuses={plan?.focuses ?? []}
            creator={null}
            workoutNote={workout.notes.find((note) => note.position === -1)?.body ?? ''}
            exercises={workout.exercises.map((exercise) => ({
              ...exercise,
              personalNote: workout.notes.find((note) => note.position === exercise.position)?.body,
            }))}
            onExercisePress={(exercise) => {
              const catalog = exercise.exerciseId ? libraryById.get(exercise.exerciseId) : null;
              setSelectedExercise(
                catalog
                  ? { ...catalog, personalNote: exercise.personalNote }
                  : { name: exercise.name, note: exercise.note, personalNote: exercise.personalNote },
              );
            }}
            actions={
              <View style={styles.actions}>
                <TrainButton label={busy ? 'Starting…' : 'Start'} fill disabled={busy} onPress={onStart} />
                <TrainButton label="Edit" tone="ghost" disabled={busy} onPress={onEdit} />
              </View>
            }
          />
        )}
      </Sheet>
      <Sheet
        visible={selectedExercise !== null}
        title={selectedExercise ? exerciseTitle(selectedExercise.name) : ''}
        wide
        onClose={() => setSelectedExercise(null)}>
        {selectedExercise ? <ExerciseDetailBody exercise={selectedExercise} /> : null}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
