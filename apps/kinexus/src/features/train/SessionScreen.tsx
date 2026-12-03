import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';

import {
  applyLoggedSets,
  canCreateShared,
  canPublishTrainGlobal,
  clusterExercises,
  exerciseSearchScore,
  formatTrackingTarget,
  generateFromCategoryMix,
  getRemixDefaultsForCategory,
  isDurationTarget,
  nextSimilarExercise,
  parseRemixSplit,
  parseWeight,
  remixCategoryOf,
  sessionHasLoggedSets,
  shuffledRestQuiz,
  targetUnitFrom,
  toStoredKg,
  trackingToUnit,
  trackingTypeFrom,
  unitToTracking,
  type ExerciseCluster,
  type RestExtra,
  type TargetUnit,
  type TrackingType,
} from '@kinexus/domain';

import { Sheet } from '@/src/features/meals/meals-kit';
import { AppModal } from '@/src/features/shell/AppModal';
import { useRestTimer } from '@/src/features/train/rest-timer-context';
import {
  abandonEmptyOpenSessions,
  abandonWorkoutSession,
  addSessionSet,
  appendSessionExercise,
  attachWorkoutToPlanDay,
  createWorkout,
  displayWeight,
  finishSession,
  linkSessionWorkout,
  loadLibrary,
  loadLiveSession,
  loadMyRestScores,
  loadRecords,
  loadRestTops,
  loadWorkoutById,
  loadWorkouts,
  moveSessionExercise,
  openSession,
  prepareToStartWorkout,
  removeSessionExercise,
  removeSessionSet,
  replaceSessionExercise,
  rewriteSessionExercises,
  saveRestBest,
  saveWorkout,
  saveWorkoutRating,
  saveWorkoutToLibrary,
  saveWorkoutUserNotes,
  updateSet,
  weightLabel,
  type LibraryExercise,
  type LiveSession,
  type RestGame,
  type RestGameScore,
  type SessionSet,
  type WorkoutDraft,
  type WorkoutExercise,
} from '@/src/features/train/api';
import { cascadeSetEdits } from '@/src/features/train/cascade-set-edits';
import { chooseResumeOrStartNew, confirmAction } from '@/src/features/train/confirm';
import { clock, exerciseFacts, exerciseTitle } from '@/src/features/train/format';
import {
  clearSessionFocusSetId,
  loadSessionFocusSetId,
  saveSessionFocusSetId,
} from '@/src/features/train/session-focus';
import { useCreator } from '@/src/features/creators/use-creator';
import { Badge, Choice, EffortBadge, ExerciseSteps, Field, MediaGallery, NoteLine, Pill, Segmented, TrainButton, TrainPage } from '@/src/features/train/ui';
import { ErrorBanner } from '@/src/features/shell/states';
import { colors, radius } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useUnits } from '@/src/lib/use-units';
import { useBackLink } from '@/src/lib/navigation';

const REST_TIMES = [60, 90, 120] as const;

const BASE_VISIBILITY = [
  { value: 'private', label: 'Only me' },
  { value: 'household', label: 'Household' },
  { value: 'people', label: 'People' },
] as const;

function templateSignature(workout: WorkoutDraft): string {
  return [...workout.exercises]
    .sort((a, b) => a.position - b.position)
    .map((exercise) => `${exercise.position}:${exercise.exerciseId ?? ''}`)
    .join('|');
}

function resolveSessionUnit(
  plan: Pick<WorkoutExercise, 'tracking' | 'targetUnit' | 'targetDistanceKm'> | undefined,
  group: SessionSet[],
): TargetUnit {
  if (plan?.targetUnit || plan?.tracking) {
    return targetUnitFrom(plan.targetUnit, plan.tracking, {
      targetDistanceKm: plan.targetDistanceKm ?? group[0]?.distanceKm ?? null,
    });
  }
  const hasDuration = group.some((set) => set.durationSec != null);
  const hasDistance = group.some((set) => set.distanceKm != null);
  if (hasDuration && !hasDistance) {
    return group.length > 1 ? 'sec' : 'min';
  }
  if (hasDistance && !hasDuration) {
    return trackingToUnit('distance', { targetDistanceKm: group[0]?.distanceKm ?? null });
  }
  if (hasDuration && hasDistance) return 'min';
  if (isDurationTarget(group[0]?.reps)) return 'min';
  return 'reps';
}

function resolveSessionTracking(
  plan: Pick<WorkoutExercise, 'tracking' | 'targetUnit' | 'targetDistanceKm'> | undefined,
  group: SessionSet[],
): TrackingType {
  if (plan?.tracking) return trackingTypeFrom(plan.tracking);
  return unitToTracking(resolveSessionUnit(plan, group));
}

function minutesFromSet(set: SessionSet): string {
  if (set.durationSec != null && set.durationSec > 0) {
    return String(Math.max(1, Math.round(set.durationSec / 60)));
  }
  const parsed = Number.parseInt(set.reps, 10);
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '';
}

function secondsFromSet(set: SessionSet): string {
  if (set.durationSec != null && set.durationSec > 0) return String(set.durationSec);
  const parsed = Number.parseInt(set.reps, 10);
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '';
}

function kmFromSet(set: SessionSet): string {
  if (set.distanceKm != null && set.distanceKm > 0) return String(set.distanceKm);
  const parsed = Number.parseFloat(set.reps);
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '';
}

function metresFromSet(set: SessionSet): string {
  if (set.distanceKm != null && set.distanceKm > 0) {
    return String(Math.max(1, Math.round(set.distanceKm * 1000)));
  }
  const parsed = Number.parseInt(set.reps, 10);
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : '';
}

function exerciseSignature(sets: SessionSet[]): string {
  const ids = new Map<number, string>();
  for (const set of sets) {
    if (!ids.has(set.position)) ids.set(set.position, set.exerciseId ?? '');
  }
  return [...ids.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([position, id]) => `${position}:${id}`)
    .join('|');
}

function findScore(scores: RestGameScore[], game: RestGame, seconds: number): number | undefined {
  return scores.find((item) => item.game === game && item.seconds === seconds)?.score;
}

function scoreBits(best?: number, top?: number): string {
  return [best ? `Best ${best}` : '', top ? `Top ${top}` : ''].filter(Boolean).join(' · ');
}

function draftFromLive(live: LiveSession, userId: string, planOnly = false): WorkoutDraft {
  const grouped = new Map<number, SessionSet[]>();
  for (const set of live.sets) {
    const group = grouped.get(set.position) ?? [];
    group.push(set);
    grouped.set(set.position, group);
  }
  return {
    id: '',
    name: live.name,
    visibility: 'private',
    splitId: live.remixSpec,
    durationMin: live.durationMin,
    createdBy: userId,
    addedBy: planOnly ? null : userId,
    shareToken: null,
    isShared: false,
    planOnly,
    inLibrary: !planOnly,
    groupWorkoutId: null,
    level: null,
    goal: null,
    equipment: [],
    sourceWorkoutId: null,
    sourceCreatorId: null,
    personIds: [],
    buddyUserIds: [],
    ratings: [],
    notes: [],
    exercises: [...grouped.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([position, group]) => ({
        id: group[0]?.id ?? String(position),
        exerciseId: group[0]?.exerciseId ?? null,
        name: group[0]?.exerciseName ?? 'Exercise',
        position,
        targetSets: group.length,
        targetReps: group[0]?.reps || '10',
        targetWeight: null,
        targetEffort: null,
        targetRpe: null,
        note: '',
        supersetId: null,
      })),
  };
}

export function SessionScreen({
  workoutId,
  liveSessionId,
  planDayId,
}: {
  workoutId?: string;
  liveSessionId?: string;
  planDayId?: string;
}) {
  const router = useRouter();
  const back = useBackLink('/train/workouts' as Href, 'Workouts');
  const goBack = back.onPress;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const narrow = width < 420;
  const { user } = useAuth();
  const { activeHousehold, people, role } = useHousehold();
  const { weightUnit } = useUnits();
  const creator = useCreator();
  const userId = user && !user.isDevBypass ? user.id : null;
  const canSave = canCreateShared(role);
  const [sets, setSets] = useState<SessionSet[]>([]);
  const [weightDraft, setWeightDraft] = useState<Record<string, string>>({});
  /** Ticked sets are locked; ids here were reopened with the edit button. */
  const [unlocked, setUnlocked] = useState<Set<string>>(() => new Set());
  const writeChains = useRef(new Map<string, Promise<void>>());

  /** Serialise writes per set so a slow earlier keystroke can't land after a later one. */
  function queueSetWrite(setId: string, write: () => Promise<void>): Promise<void> {
    const previous = writeChains.current.get(setId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(write);
    writeChains.current.set(setId, next);
    return next.catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Could not save set');
    });
  }

  useEffect(() => {
    setWeightDraft({});
  }, [weightUnit]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [workout, setWorkout] = useState<WorkoutDraft | null>(null);
  const visibilityOptions = useMemo(() => {
    const canGlobal =
      creator.isApprovedCreator &&
      canPublishTrainGlobal({
        level: workout?.level ?? null,
        goal: workout?.goal ?? null,
        equipment: workout?.equipment ?? [],
      });
    return canGlobal
      ? ([...BASE_VISIBILITY, { value: 'global', label: 'Everyone' }] as const)
      : BASE_VISIBILITY;
  }, [creator.isApprovedCreator, workout?.equipment, workout?.goal, workout?.level]);
  const [savedSignature, setSavedSignature] = useState<string | null>(null);
  const [restSeconds, setRestSeconds] = useState<number>(90);
  const [restOpen, setRestOpen] = useState(false);
  const [setPrompt, setSetPrompt] = useState(false);
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [offered, setOffered] = useState<Record<number, string[]>>({});
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mode, setMode] = useState<'full' | 'compact'>('full');
  const [scoreOpen, setScoreOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveVisibility, setSaveVisibility] = useState<WorkoutDraft['visibility']>('private');
  useEffect(() => {
    if (saveVisibility === 'global' && !visibilityOptions.some((option) => option.value === 'global')) {
      setSaveVisibility('private');
    }
  }, [saveVisibility, visibilityOptions]);
  const [savePeople, setSavePeople] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [remixing, setRemixing] = useState(false);
  const [records, setRecords] = useState<Awaited<ReturnType<typeof loadRecords>>>({});
  const [myScores, setMyScores] = useState<RestGameScore[]>([]);
  const [topScores, setTopScores] = useState<RestGameScore[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const rest = useRestTimer();
  const restLabelRef = useRef('Rest');
  const remixingRef = useRef(false);
  const finishRestRef = useRef<() => void>(() => undefined);
  const scoresRef = useRef({ mine: myScores, tops: topScores });
  scoresRef.current = { mine: myScores, tops: topScores };
  const scrollRef = useRef<ScrollView>(null);
  const scrollYRef = useRef(0);
  const setRowRefs = useRef<Record<string, View | null>>({});
  const focusRestoreAttempted = useRef(false);
  const remaining = rest.remainingSec;
  const resting = rest.active;

  function rememberFocus(setId: string) {
    if (sessionId) void saveSessionFocusSetId(sessionId, setId);
  }

  function scrollToSet(setId: string) {
    const row = setRowRefs.current[setId];
    const scroll = scrollRef.current;
    if (!row || !scroll) return;
    row.measureInWindow((_x, y) => {
      scroll.measureInWindow((_sx, sy) => {
        const nextY = Math.max(0, scrollYRef.current + (y - sy) - 16);
        scroll.scrollTo({ y: nextY, animated: false });
      });
    });
  }

  useEffect(() => {
    if (!userId) return;
    void Promise.all([loadMyRestScores(userId), loadRestTops()])
      .then(([mine, tops]) => {
        setMyScores(mine);
        setTopScores(tops);
      })
      .catch(() => undefined);
  }, [userId]);

  const activeHouseholdId = activeHousehold?.id ?? null;
  useEffect(() => {
    if (!activeHouseholdId || !userId) return;
    const householdId = activeHouseholdId;
    let cancelled = false;
    void (async () => {
      try {
        if (liveSessionId) {
          const live = await loadLiveSession(liveSessionId);
          if (cancelled) return;
          if (!live || live.finishedAt) {
            setError(live?.finishedAt ? 'This workout is already finished' : 'Workout is not available');
            return;
          }
          const ids = [...new Set(live.sets.flatMap((set) => (set.exerciseId ? [set.exerciseId] : [])))];
          const nextRecords = await loadRecords(userId, ids);
          if (cancelled) return;
          setRecords(nextRecords);
          setSessionId(live.id);
          setSets(live.sets);
          if (live.workoutId) {
            const workouts = await loadWorkouts(householdId);
            const found = workouts.find((item) => item.id === live.workoutId);
            if (found) {
              setWorkout(found);
              setSavedSignature(templateSignature(found));
              void loadLibrary().then(setLibrary).catch(() => undefined);
              return;
            }
          }
          setWorkout(draftFromLive(live, userId, Boolean(planDayId)));
          setSavedSignature(null);
          void loadLibrary().then(setLibrary).catch(() => undefined);
          return;
        }
        if (!workoutId) return;
        const byId = await loadWorkoutById(workoutId);
        const workouts = byId ? [] : await loadWorkouts(householdId);
        const found = byId ?? workouts.find((item) => item.id === workoutId);
        if (!found) {
          setError('Workout is not available');
          return;
        }
        if (cancelled) return;
        const { resume } = await prepareToStartWorkout(userId);
        if (cancelled) return;
        if (resume?.workoutId === found.id) {
          router.replace(
            `/train/session/live/${resume.id}${
              planDayId ? `?dayId=${encodeURIComponent(planDayId)}` : ''
            }` as Href,
          );
          return;
        }
        if (resume) {
          const choice = await chooseResumeOrStartNew();
          if (cancelled) return;
          if (choice === 'resume') {
            router.replace(`/train/session/live/${resume.id}` as Href);
            return;
          }
          if (choice === 'cancel') {
            router.back();
            return;
          }
          await abandonWorkoutSession(resume.id);
        }
        await abandonEmptyOpenSessions(userId);
        if (cancelled) return;
        setWorkout(found);
        setSavedSignature(templateSignature(found));
        void loadLibrary().then(setLibrary).catch(() => undefined);
        const ids = found.exercises.flatMap((exercise) => (exercise.exerciseId ? [exercise.exerciseId] : []));
        const nextRecords = await loadRecords(userId, ids);
        if (cancelled) return;
        setRecords(nextRecords);
        const opened = await openSession({ householdId, userId, workout: found, records: nextRecords });
        if (cancelled) return;
        setSessionId(opened.sessionId);
        setSets(opened.sets);
        // Pin the URL to the live session so back, refresh and rest-timer links
        // resume it instead of re-entering the start flow.
        router.replace(`/train/session/live/${opened.sessionId}` as Href);
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not start');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeHouseholdId, userId, workoutId, liveSessionId, planDayId]);

  useEffect(() => {
    focusRestoreAttempted.current = false;
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || sets.length === 0 || focusRestoreAttempted.current) return;
    focusRestoreAttempted.current = true;
    let cancelled = false;
    void (async () => {
      const saved = await loadSessionFocusSetId(sessionId);
      if (cancelled) return;
      const fallback = sets.find((set) => !set.done)?.id ?? sets[0]?.id ?? null;
      const target =
        saved && sets.some((set) => set.id === saved) ? saved : fallback;
      if (!target) return;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!cancelled) scrollToSet(target);
        });
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId, sets]);

  const groups = useMemo(() => {
    const map = new Map<number, SessionSet[]>();
    for (const set of sets) {
      const group = map.get(set.position) ?? [];
      group.push(set);
      map.set(set.position, group);
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0]);
  }, [sets]);

  const remix = parseRemixSplit(workout?.splitId);
  const remixDirty = Boolean(remix) && savedSignature !== exerciseSignature(sets);

  const addResults = useMemo(() => {
    const query = addQuery.trim();
    const taken = new Set(sets.flatMap((set) => (set.exerciseId ? [set.exerciseId] : [])));
    const scored = library
      .filter((exercise) => exercise.status === 'active' && !exercise.mergedInto)
      .map((exercise) => {
        const haystack = [
          exercise.name,
          ...exercise.aliases,
          exercise.bodyPart,
          exercise.targetMuscle,
          exercise.equipment,
          exercise.category,
        ]
          .filter(Boolean)
          .join(' ');
        const score = query ? exerciseSearchScore(query, haystack) : 1;
        return score == null ? null : { exercise, score };
      })
      .filter((row): row is { exercise: LibraryExercise; score: number } => Boolean(row))
      .filter((row) => !taken.has(row.exercise.id))
      .sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name));
    return scored.slice(0, query ? 40 : 30).map((row) => row.exercise);
  }, [addQuery, library, sets]);

  async function openAddExercise() {
    setAddOpen(true);
    setAddQuery('');
    setError(null);
    try {
      await ensureLibrary();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load exercises');
    }
  }

  async function addExerciseToSession(exercise: LibraryExercise) {
    if (adding) return;
    setAdding(true);
    setError(null);
    try {
      if (!sessionId) throw new Error('Session is not ready');
      if (!activeHousehold || !userId) throw new Error('Sign in to add an exercise');
      const category = remixCategoryOf(exercise);
      const defaults = getRemixDefaultsForCategory(category ?? 'Full Body');
      const loaded = records[exercise.id]
        ? records
        : { ...records, ...(await loadRecords(userId, [exercise.id])) };
      if (loaded !== records) setRecords(loaded);
      const nextSets = await appendSessionExercise({
        sessionId,
        householdId: activeHousehold.id,
        userId,
        exerciseId: exercise.id,
        name: exercise.name,
        targetSets: defaults.sets,
        targetReps: loaded[exercise.id]?.lastReps?.trim() || defaults.reps,
        lastWeight: loaded[exercise.id]?.lastWeight ?? '',
      });
      setSets(nextSets);
      setAddOpen(false);
      setAddQuery('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add exercise');
    } finally {
      setAdding(false);
    }
  }

  async function askRemoveExercise(position: number, name: string) {
    if (!sessionId) {
      setError('Session is not ready');
      throw new Error('Session is not ready');
    }
    const confirmed = await confirmAction('Remove exercise?', exerciseTitle(name));
    if (!confirmed) return;
    setError(null);
    try {
      const nextSets = await removeSessionExercise({ sessionId, position });
      setSets(nextSets);
      setOffered((current) => {
        if (!(position in current)) return current;
        const next = { ...current };
        delete next[position];
        return next;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not remove exercise');
    }
  }

  async function moveExercise(position: number, direction: -1 | 1) {
    if (!sessionId) return;
    setError(null);
    try {
      const nextSets = await moveSessionExercise({ sessionId, position, direction });
      setSets(nextSets);
      setOffered({});
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not move exercise');
    }
  }

  async function addSet(position: number) {
    if (!sessionId || !activeHousehold || !userId) return;
    setError(null);
    try {
      const nextSets = await addSessionSet({
        sessionId,
        householdId: activeHousehold.id,
        userId,
        position,
      });
      setSets(nextSets);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not add set');
    }
  }

  async function dropSet(position: number) {
    if (!sessionId) return;
    setError(null);
    try {
      const nextSets = await removeSessionSet({ sessionId, position });
      setSets(nextSets);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not remove set');
    }
  }

  async function rememberScore(uid: string, game: RestGame, seconds: number, score: number) {
    const previousMine = scoresRef.current.mine;
    const previousTops = scoresRef.current.tops;
    const prev = findScore(previousMine, game, seconds) ?? 0;
    if (score <= prev) return;
    const nextMine = [...previousMine.filter((item) => item.game !== game || item.seconds !== seconds), { game, seconds, score }];
    const prevTop = findScore(previousTops, game, seconds) ?? 0;
    const nextTops = score > prevTop ? [...previousTops.filter((item) => item.game !== game || item.seconds !== seconds), { game, seconds, score }] : previousTops;
    scoresRef.current = { mine: nextMine, tops: nextTops };
    setMyScores(nextMine);
    if (nextTops !== previousTops) setTopScores(nextTops);
    try {
      await saveRestBest(uid, { game, seconds, score });
    } catch (err: unknown) {
      scoresRef.current = { mine: previousMine, tops: previousTops };
      setMyScores(previousMine);
      setTopScores(previousTops);
      setError(err instanceof Error ? err.message : 'Could not save the score');
    }
  }

  finishRestRef.current = () => {
    const game = rest.extra;
    const seconds = rest.totalSec || restSeconds;
    const score = rest.score;
    rest.dismiss();
    if (userId && (game === 'quiz' || game === 'memory') && score > 0) void rememberScore(userId, game, seconds, score);
  };

  useEffect(() => {
    if (!userId) {
      rest.setOnComplete(null);
      return;
    }
    rest.setOnComplete((info) => {
      if ((info.extra === 'quiz' || info.extra === 'memory') && info.score > 0) {
        void rememberScore(userId, info.extra, info.totalSec, info.score);
      }
    });
    return () => rest.setOnComplete(null);
  }, [rest, userId]);

  async function patch(set: SessionSet, next: Partial<SessionSet>, weightDisplay?: string) {
    rememberFocus(set.id);
    let weight = next.weight ?? set.weight;
    if (weightDisplay !== undefined) {
      const trimmed = weightDisplay.trim();
      if (!trimmed) weight = '';
      else {
        const parsed = parseWeight(trimmed);
        if (parsed == null) return;
        weight = String(toStoredKg(parsed, weightUnit));
      }
    }
    const updated = { ...set, ...next, weight };
    const cascadeValues =
      weightDisplay !== undefined ||
      next.weight !== undefined ||
      next.reps !== undefined ||
      next.durationSec !== undefined ||
      next.distanceKm !== undefined;
    const valuePatch: Partial<SessionSet> = {};
    if (weightDisplay !== undefined || next.weight !== undefined) valuePatch.weight = updated.weight;
    if (next.reps !== undefined) valuePatch.reps = updated.reps;
    if (next.durationSec !== undefined) valuePatch.durationSec = updated.durationSec;
    if (next.distanceKm !== undefined) valuePatch.distanceKm = updated.distanceKm;

    let nextSets: SessionSet[] = [];
    setSets((current) => {
      nextSets = cascadeValues
        ? cascadeSetEdits(current, set.id, valuePatch).map((item) => (item.id === set.id ? updated : item))
        : current.map((item) => (item.id === set.id ? updated : item));
      return nextSets;
    });

    if (weightDisplay !== undefined) {
      setWeightDraft((current) => {
        const draft = { ...current, [set.id]: weightDisplay };
        for (const item of nextSets) {
          if (item.id === set.id) continue;
          if (item.done || item.position !== set.position || item.setIndex <= set.setIndex) continue;
          draft[item.id] = weightDisplay;
        }
        return draft;
      });
    }

    const persistTargets = cascadeValues
      ? nextSets.filter(
          (item) =>
            item.id === set.id ||
            (!item.done && item.position === set.position && item.setIndex > set.setIndex),
        )
      : [updated];

    await Promise.all(
      persistTargets.map((item) =>
        queueSetWrite(item.id, () =>
          updateSet(
            item.id,
            {
              weight: weightDisplay !== undefined ? weightDisplay : item.weight,
              reps: item.reps,
              durationSec: item.durationSec,
              distanceKm: item.distanceKm,
            },
            weightDisplay !== undefined ? weightUnit : 'kg',
          ),
        ),
      ),
    );
  }

  async function markSetsDone(targets: SessionSet[], done: boolean) {
    if (targets.length === 0) return;
    const ids = new Set(targets.map((set) => set.id));
    // Carry each ticked set's values into the next open row of the same exercise.
    const prefilled: SessionSet[] = [];
    if (done) {
      for (const target of targets) {
        const source = sets.find((item) => item.id === target.id) ?? target;
        const below = sets
          .filter((item) => item.position === target.position && item.setIndex > target.setIndex)
          .sort((a, b) => a.setIndex - b.setIndex)[0];
        if (!below || below.done || ids.has(below.id)) continue;
        prefilled.push({
          ...below,
          weight: source.weight,
          reps: source.reps,
          durationSec: source.durationSec,
          distanceKm: source.distanceKm,
        });
      }
    }
    const prefillById = new Map(prefilled.map((item) => [item.id, item]));
    let nextSets: SessionSet[] = [];
    setSets((current) => {
      nextSets = current.map((item) =>
        ids.has(item.id) ? { ...item, done } : (prefillById.get(item.id) ?? item),
      );
      return nextSets;
    });
    setUnlocked((current) => {
      if (![...ids].some((id) => current.has(id))) return current;
      const next = new Set(current);
      for (const id of ids) next.delete(id);
      return next;
    });
    if (prefilled.length > 0) {
      setWeightDraft((current) => {
        const next = { ...current };
        for (const item of prefilled) delete next[item.id];
        return next;
      });
    }
    if (done) {
      const anchor = targets[targets.length - 1];
      const nextOpen =
        (anchor
          ? nextSets.find(
              (item) =>
                !item.done &&
                (item.position > anchor.position ||
                  (item.position === anchor.position && item.setIndex > anchor.setIndex)),
            )
          : null) ?? nextSets.find((item) => !item.done);
      if (nextOpen) rememberFocus(nextOpen.id);
      else if (anchor) rememberFocus(anchor.id);
    } else if (targets[0]) {
      rememberFocus(targets[0].id);
    }
    await Promise.all([
      ...targets
        .filter((set) => set.done !== done)
        .map((set) => queueSetWrite(set.id, () => updateSet(set.id, { done }))),
      ...prefilled.map((item) =>
        queueSetWrite(item.id, () =>
          updateSet(item.id, {
            weight: item.weight,
            reps: item.reps,
            durationSec: item.durationSec,
            distanceKm: item.distanceKm,
          }),
        ),
      ),
    ]);
  }

  function setsInClusterRound(cluster: ExerciseCluster, setIndex: number): SessionSet[] {
    const found: SessionSet[] = [];
    for (const slot of cluster.indices) {
      const group = groups[slot]?.[1];
      if (!group) continue;
      const match = group.find((item) => item.setIndex === setIndex);
      if (match) found.push(match);
    }
    return found;
  }

  function setsInCluster(cluster: ExerciseCluster): SessionSet[] {
    return cluster.indices.flatMap((slot) => groups[slot]?.[1] ?? []);
  }

  async function toggleClusterSet(cluster: ExerciseCluster, set: SessionSet, label: string) {
    const done = !set.done;
    const targets = cluster.type === 'superset' ? setsInClusterRound(cluster, set.setIndex) : [set];
    await markSetsDone(targets, done);
    if (done) {
      restLabelRef.current = label;
      setSetPrompt(true);
    }
  }

  async function toggleClusterExercise(cluster: ExerciseCluster, group: SessionSet[], done: boolean, label: string) {
    const targets = cluster.type === 'superset' ? setsInCluster(cluster) : group;
    await markSetsDone(targets, done);
    if (done) {
      restLabelRef.current = label;
      setSetPrompt(true);
    }
  }

  function beginRest(game: RestExtra) {
    setRestOpen(false);
    setSetPrompt(false);
    const sessionHref = liveSessionId
      ? `/train/session/live/${liveSessionId}${planDayId ? `?dayId=${encodeURIComponent(planDayId)}` : ''}`
      : workoutId
        ? `/train/session/${workoutId}`
        : null;
    const label = (restLabelRef.current || workout?.name || 'Rest').trim() || 'Rest';
    requestAnimationFrame(() => {
      rest.start({ seconds: restSeconds, extra: game, label, sessionHref });
    });
  }

  function onGameScore(score: number) {
    rest.setScore(score);
  }

  function confirmRemix() {
    if (!remix || remixingRef.current) return;
    void rerollMix(remix);
  }

  async function catalogForRemix() {
    const catalog = library.length ? library : await loadLibrary();
    setLibrary(catalog);
    return catalog;
  }

  async function rerollMix(spec: { categories: string[]; weights: number[] }) {
    if (!workout || !sessionId || !activeHousehold || !userId || remixingRef.current) return;
    remixingRef.current = true;
    setRemixing(true);
    setError(null);
    try {
      const catalog = await catalogForRemix();
      const duration = workout.durationMin ?? 40;
      const currentIds = new Set(sets.flatMap((set) => (set.exerciseId ? [set.exerciseId] : [])));
      const fresh = catalog.filter((exercise) => !currentIds.has(exercise.id));
      let picks = generateFromCategoryMix(spec.categories, spec.weights, duration, fresh);
      if (picks.length < 3) picks = generateFromCategoryMix(spec.categories, spec.weights, duration, catalog);
      if (picks.length < 3) {
        setError('Not enough exercises for this mix.');
        return;
      }
      const nextRecords = await loadRecords(
        userId,
        picks.map((pick) => pick.exerciseId),
      );
      const merged = { ...records, ...nextRecords };
      setRecords(merged);
      const nextSets = await rewriteSessionExercises({
        sessionId,
        householdId: activeHousehold.id,
        userId,
        exercises: picks.map((pick) => ({
          exerciseId: pick.exerciseId,
          name: pick.name,
          targetSets: pick.targetSets,
          targetReps: pick.targetReps,
        })),
        records: merged,
      });
      setSets(nextSets);
      setOffered({});
      setDetailId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not remix');
    } finally {
      remixingRef.current = false;
      setRemixing(false);
    }
  }

  async function ensureLibrary() {
    if (library.length > 0) return library;
    const catalog = await loadLibrary();
    setLibrary(catalog);
    return catalog;
  }

  async function swapSlot(position: number, group: SessionSet[]) {
    const currentId = group[0]?.exerciseId;
    if (!currentId || !sessionId || !userId) return;
    const catalog = await ensureLibrary();
    const taken = groups.flatMap(([slot, slotGroup]) => {
      const id = slotGroup[0]?.exerciseId;
      return slot !== position && id ? [id] : [];
    });
    const result = nextSimilarExercise(currentId, catalog, offered[position] ?? [currentId], taken);
    if (!result) {
      setError('No similar exercise');
      return;
    }
    const loaded = records[result.exercise.id] ? records : { ...records, ...(await loadRecords(userId, [result.exercise.id])) };
    if (loaded !== records) setRecords(loaded);
    const lastWeight = loaded[result.exercise.id]?.lastWeight ?? '';
    const lastReps = loaded[result.exercise.id]?.lastReps?.trim() ?? '';
    await replaceSessionExercise({
      sessionId,
      position,
      exerciseId: result.exercise.id,
      name: result.exercise.name,
      lastWeight,
    });
    const swapped = group.map((set) => ({
      ...set,
      exerciseId: result.exercise.id,
      exerciseName: result.exercise.name,
      weight: lastWeight,
      reps: lastReps || set.reps,
      done: false,
    }));
    if (lastReps) {
      await Promise.all(swapped.map((set) => updateSet(set.id, { reps: set.reps, done: false })));
    }
    setOffered((current) => ({ ...current, [position]: result.offeredIds }));
    setSets((existing) =>
      existing.map((set) => {
        const hit = swapped.find((row) => row.id === set.id);
        return hit ?? set;
      }),
    );
    setDetailId((current) => (current === currentId ? result.exercise.id : current));
    setError(null);
  }

  function savedPlan(position: number, exerciseId: string | null | undefined) {
    if (!workout?.id || !exerciseId) return undefined;
    return workout.exercises.find((item) => item.position === position && item.exerciseId === exerciseId);
  }

  async function savePersonalNote(position: number, body: string) {
    if (!workout?.id || !userId || !activeHousehold) return;
    const previous = workout.notes;
    const notes = [...previous.filter((note) => note.position !== position), { position, body }];
    setWorkout({ ...workout, notes });
    try {
      await saveWorkoutUserNotes({ workoutId: workout.id, userId, householdId: activeHousehold.id, notes });
    } catch (err: unknown) {
      setWorkout({ ...workout, notes: previous });
      setError(err instanceof Error ? err.message : 'Could not save your note');
    }
  }

  function openSave() {
    const owns = Boolean(workout?.id && workout.createdBy === userId);
    setSaveName(workout?.name ?? '');
    setSaveVisibility(owns && workout ? workout.visibility : 'private');
    setSavePeople(owns && workout ? workout.personIds : []);
    setSaveError(null);
    setSaveOpen(true);
  }

  async function saveRemix() {
    if (!workout || !sessionId || !activeHousehold || !userId || saving || !workout.splitId) return;
    const name = saveName.trim();
    if (!name) return;
    const exercises: WorkoutExercise[] = groups.flatMap(([position, group]) => {
      const exerciseId = group[0]?.exerciseId;
      if (!exerciseId) return [];
      return [
        {
          id: group[0]?.id ?? String(position),
          exerciseId,
          name: group[0]?.exerciseName ?? 'Exercise',
          position,
          targetSets: group.length,
          targetReps: group[0]?.reps || '10',
          targetWeight: null,
          targetEffort: null,
          targetRpe: null,
          note: '',
          supersetId: null,
        },
      ];
    });
    const personIds = saveVisibility === 'people' ? savePeople : [];
    const payload = exercises.flatMap((exercise) =>
      exercise.exerciseId
        ? [
            {
              exerciseId: exercise.exerciseId,
              name: exercise.name,
              targetSets: exercise.targetSets,
              targetReps: exercise.targetReps,
              targetWeight: exercise.targetWeight,
              targetEffort: exercise.targetEffort,
              targetRpe: exercise.targetRpe,
            },
          ]
        : [],
    );
    const owns = Boolean(workout.id && workout.createdBy === userId);
    setSaving(true);
    setSaveError(null);
    try {
      const buddyUserIds = owns ? workout.buddyUserIds : [];
      const id = owns ? workout.id : await createWorkout({
        householdId: activeHousehold.id,
        userId,
        name,
        visibility: saveVisibility,
        splitId: workout.splitId,
        durationMin: workout.durationMin,
        level: workout.level,
        goal: workout.goal,
        equipment: workout.equipment,
        personIds,
        buddyUserIds: [],
        exercises: payload,
      });
      if (owns) {
        await saveWorkout(workout.id, activeHousehold.id, {
          name,
          visibility: saveVisibility,
          splitId: workout.splitId,
          durationMin: workout.durationMin,
          level: workout.level,
          goal: workout.goal,
          equipment: workout.equipment,
          personIds,
          buddyUserIds,
          exercises: payload,
        });
      }
      await linkSessionWorkout(sessionId, id, name);
      setWorkout({
        ...workout,
        id,
        name,
        visibility: saveVisibility,
        personIds,
        buddyUserIds,
        exercises,
        notes: owns ? workout.notes : [],
        ratings: owns ? workout.ratings : [],
      });
      setSavedSignature(exerciseSignature(sets));
      setSaveOpen(false);
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : 'Could not save the workout');
    } finally {
      setSaving(false);
    }
  }

  async function complete(score: number | null) {
    if (!sessionId || !userId || finishing) return;
    setFinishing(true);
    setError(null);
    if (rest.active) rest.dismiss();
    try {
      const sessionExercises = groups.flatMap(([position, group]) => {
        const exerciseId = group[0]?.exerciseId;
        if (!exerciseId) return [];
        const plan = savedPlan(position, exerciseId);
        const unit = resolveSessionUnit(plan, group);
        const tracking = resolveSessionTracking(plan, group);
        return [
          {
            exerciseId,
            name: group[0]?.exerciseName ?? 'Exercise',
            tracking,
            targetUnit: unit,
            targetSets: group.length,
            targetReps: group[0]?.reps || '10',
            targetDurationSec: group[0]?.durationSec ?? plan?.targetDurationSec ?? null,
            targetDistanceKm:
              unit === 'min' || unit === 'km' || unit === 'm'
                ? (group[0]?.distanceKm ?? plan?.targetDistanceKm ?? null)
                : null,
            targetWeight: null as number | null,
            targetEffort: null,
            targetRpe: null,
          },
        ];
      });
      let linkedWorkoutId = workout?.id || null;
      const ownsWorkout = Boolean(activeHousehold && linkedWorkoutId && workout?.createdBy === userId);
      if (ownsWorkout && activeHousehold && workout && linkedWorkoutId) {
        const templateEmpty = workout.exercises.length === 0;
        const signatureChanged = savedSignature !== exerciseSignature(sets);
        if (sessionExercises.length > 0 && (templateEmpty || signatureChanged || remixDirty)) {
          await saveWorkout(linkedWorkoutId, activeHousehold.id, {
            name: workout.name,
            visibility: workout.visibility,
            splitId: workout.splitId,
            durationMin: workout.durationMin,
            level: workout.level,
            goal: workout.goal,
            equipment: workout.equipment,
            personIds: workout.personIds,
            buddyUserIds: workout.buddyUserIds,
            exercises: sessionExercises,
          });
        }
      } else if (
        planDayId &&
        activeHousehold &&
        !linkedWorkoutId &&
        sessionHasLoggedSets(sets) &&
        sessionExercises.length > 0
      ) {
        const name = (workout?.name || 'Train').trim() || 'Train';
        linkedWorkoutId = await createWorkout({
          householdId: activeHousehold.id,
          userId,
          name,
          visibility: 'private',
          splitId: null,
          durationMin: workout?.durationMin ?? null,
          planOnly: true,
          personIds: [],
          exercises: sessionExercises,
        });
        await attachWorkoutToPlanDay({ userId, dayId: planDayId, workoutId: linkedWorkoutId });
        await linkSessionWorkout(sessionId, linkedWorkoutId, name);
      }
      await finishSession({
        sessionId,
        userId,
        sets,
        records,
        workoutId: linkedWorkoutId,
      });
      await clearSessionFocusSetId(sessionId);
      if (score !== null && activeHousehold && linkedWorkoutId) {
        await saveWorkoutRating({
          workoutId: linkedWorkoutId,
          userId,
          householdId: activeHousehold.id,
          score,
        });
      }
      const shouldOfferSave =
        Boolean(linkedWorkoutId) &&
        (workout?.planOnly || Boolean(planDayId)) &&
        sessionHasLoggedSets(sets);
      if (shouldOfferSave && linkedWorkoutId) {
        const saveIt = await confirmAction(
          'Save to my workouts?',
          'Keeps this workout in your Workouts list. It stays on the plan either way.',
        );
        if (saveIt) await saveWorkoutToLibrary(linkedWorkoutId);
      }
      goBack();
    } catch (err: unknown) {
      setScoreOpen(false);
      setError(err instanceof Error ? err.message : 'Could not finish the workout');
      setFinishing(false);
    }
  }

  async function askFinish() {
    if (!sessionId || finishing) return;
    if (workout?.id) {
      setScoreOpen(true);
      return;
    }
    const confirmed = await confirmAction('Finish', 'End this workout?');
    if (!confirmed) return;
    await complete(null);
  }

  const activeSeconds = rest.totalSec || restSeconds;
  const activeBest =
    rest.extra === 'quiz' || rest.extra === 'memory' ? findScore(myScores, rest.extra, activeSeconds) : undefined;
  const activeTop =
    rest.extra === 'quiz' || rest.extra === 'memory' ? findScore(topScores, rest.extra, activeSeconds) : undefined;

  return (
    <TrainPage>
      <View style={styles.pageHead}>
        <Text style={styles.pageTitle} numberOfLines={1}>
          {workout?.name || 'Workout'}
        </Text>
        <View style={styles.pageActions}>
          {canSave && remixDirty ? (
            <Pressable onPress={openSave} hitSlop={8} accessibilityRole="button" accessibilityLabel="Save workout">
              <Text style={styles.pageBack}>Save</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={goBack} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Back to ${back.label}`}>
            <Text style={styles.pageBack}>← {back.label}</Text>
          </Pressable>
        </View>
      </View>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        onScroll={(event) => {
          scrollYRef.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}>
        <ErrorBanner message={error} />
        <Segmented
          value={mode}
          options={[
            { value: 'full', label: 'Full' },
            { value: 'compact', label: 'Compact' },
          ]}
          onChange={setMode}
        />
        {groups.length === 0 ? (
          <View style={styles.emptySession}>
            <Text style={styles.emptyTitle}>Add exercises as you go</Text>
            <TrainButton label="Add exercise" fill onPress={() => void openAddExercise()} disabled={!sessionId} />
          </View>
        ) : null}
        {userId && workout?.id ? (
          <NoteLine
            label="Mine"
            value={workout.notes.find((note) => note.position === -1)?.body ?? ''}
            editable
            maxLength={280}
            onSave={(body) => void savePersonalNote(-1, body)}
          />
        ) : null}
        {clusterExercises(
          groups.map(([, group]) => ({
            supersetId: savedPlan(group[0]?.position ?? -1, group[0]?.exerciseId)?.supersetId ?? null,
          })),
        ).map((cluster, clusterIndex) => {
          const cards = cluster.indices.map((slot) => {
            const entry = groups[slot];
            if (!entry) return null;
            const [position, group] = entry;
            const name = group[0]?.exerciseName ?? 'Exercise';
            const exerciseId = group[0]?.exerciseId;
            const record = exerciseId ? records[exerciseId] : undefined;
            const plan = savedPlan(position, exerciseId);
            const unit = resolveSessionUnit(plan, group);
            const tracking = resolveSessionTracking(plan, group);
            const progress =
              unit === 'reps' ? applyLoggedSets(record ?? null, group) : null;
            const doneCount = group.filter((set) => set.done).length;
            const targetReps = group[0]?.reps || '';
            const targetRepsHint = (plan?.targetReps || targetReps).trim();
            const showOptionalKm =
              unit === 'min' &&
              ((plan?.targetDistanceKm != null && plan.targetDistanceKm > 0) ||
                group.some((set) => set.distanceKm != null && set.distanceKm > 0));
            const trackingLabel = formatTrackingTarget({
              tracking,
              targetUnit: unit,
              targetSets: plan?.targetSets ?? group.length,
              targetReps: plan?.targetReps || targetReps,
              targetDurationSec: plan?.targetDurationSec ?? group[0]?.durationSec ?? null,
              targetDistanceKm: plan?.targetDistanceKm ?? group[0]?.distanceKm ?? null,
            });
            const part = cluster.type === 'superset' ? `Part ${cluster.indices.indexOf(slot) + 1}` : '';
            if (mode === 'compact') {
              const exerciseDone = group.length > 0 && doneCount === group.length;
              return (
                <View
                  key={position}
                  ref={(node) => {
                    for (const set of group) setRowRefs.current[set.id] = node;
                  }}
                  style={[styles.compactRow, exerciseDone && styles.compactRowDone]}>
                  <View style={styles.compactBody}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        if (exerciseId) setDetailId(exerciseId);
                      }}
                      style={styles.compactCopy}>
                      <Text style={styles.compactName} numberOfLines={1}>
                        {exerciseTitle(name)}
                      </Text>
                      <Text style={styles.compactMeta}>{trackingLabel}</Text>
                    </Pressable>
                    {userId && workout?.id ? (
                      <NoteLine
                        label="Mine"
                        value={workout.notes.find((item) => item.position === position)?.body ?? ''}
                        editable
                        maxLength={280}
                        onSave={(body) => void savePersonalNote(position, body)}
                      />
                    ) : null}
                    <View style={styles.compactActions}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${exerciseTitle(name)} up`}
                        disabled={groups[0]?.[0] === position}
                        onPress={() => void moveExercise(position, -1)}
                        hitSlop={8}>
                        <Text style={[styles.swap, groups[0]?.[0] === position && styles.actionDisabled]}>Up</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${exerciseTitle(name)} down`}
                        disabled={groups[groups.length - 1]?.[0] === position}
                        onPress={() => void moveExercise(position, 1)}
                        hitSlop={8}>
                        <Text style={[styles.swap, groups[groups.length - 1]?.[0] === position && styles.actionDisabled]}>
                          Down
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Swap ${exerciseTitle(name)}`}
                        onPress={() => void swapSlot(position, group)}
                        hitSlop={8}>
                        <Text style={styles.swap}>Swap</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${exerciseTitle(name)}`}
                        onPress={() => void askRemoveExercise(position, name)}
                        hitSlop={8}>
                        <Text style={styles.remove}>Remove</Text>
                      </Pressable>
                    </View>
                  </View>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: exerciseDone }}
                    accessibilityLabel={exerciseDone ? `${exerciseTitle(name)} done` : `Check off ${exerciseTitle(name)}`}
                    onPress={() => {
                      void toggleClusterExercise(cluster, group, !exerciseDone, exerciseTitle(name));
                    }}
                    hitSlop={8}
                    style={[styles.setCheck, exerciseDone && styles.setCheckOn]}>
                    <Text style={[styles.setCheckMark, exerciseDone && styles.setCheckMarkOn]}>{exerciseDone ? '✓' : ''}</Text>
                  </Pressable>
                </View>
              );
            }
            const targetLabel = unit === 'reps' ? weightLabel(plan?.targetWeight, weightUnit) : '';
            const lastWeightBit = unit === 'reps' ? weightLabel(record?.lastWeight, weightUnit) : '';
            const lastRepsBit = unit === 'reps' ? (record?.lastReps || '').trim() : '';
            const lastLabel =
              lastWeightBit && lastRepsBit
                ? `${lastWeightBit} × ${lastRepsBit}`
                : lastWeightBit || lastRepsBit;
            const metaBits = [
              part,
              unit === 'reps' ? `${doneCount}/${group.length}` : trackingLabel,
              plan?.targetRpe != null ? `RPE ${plan.targetRpe}` : '',
              targetLabel,
              lastLabel ? `Last ${lastLabel}` : '',
            ].filter(Boolean);
            return (
              <View key={position} style={styles.exercise}>
                <View style={styles.exerciseHead}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (exerciseId) setDetailId(exerciseId);
                    }}
                    style={styles.exerciseCopy}>
                    <Text style={styles.exerciseName}>{exerciseTitle(name)}</Text>
                    <View style={styles.exerciseMetaRow}>
                      {plan?.targetEffort ? <EffortBadge effort={plan.targetEffort} /> : null}
                      {metaBits.length > 0 ? <Text style={styles.exerciseMeta}>{metaBits.join(' · ')}</Text> : null}
                    </View>
                  </Pressable>
                  {progress?.isPr ? <Badge label="PR" /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${exerciseTitle(name)} up`}
                    disabled={groups[0]?.[0] === position}
                    onPress={() => void moveExercise(position, -1)}
                    hitSlop={8}>
                    <Text style={[styles.swap, groups[0]?.[0] === position && styles.actionDisabled]}>Up</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Move ${exerciseTitle(name)} down`}
                    disabled={groups[groups.length - 1]?.[0] === position}
                    onPress={() => void moveExercise(position, 1)}
                    hitSlop={8}>
                    <Text style={[styles.swap, groups[groups.length - 1]?.[0] === position && styles.actionDisabled]}>
                      Down
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Swap ${exerciseTitle(name)}`}
                    onPress={() => void swapSlot(position, group)}
                    hitSlop={8}>
                    <Text style={styles.swap}>Swap</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${exerciseTitle(name)}`}
                    onPress={() => void askRemoveExercise(position, name)}
                    hitSlop={8}>
                    <Text style={styles.remove}>Remove</Text>
                  </Pressable>
                </View>
                {plan?.note ? <NoteLine label="Note" value={plan.note} editable={false} onSave={() => undefined} /> : null}
                {userId && workout?.id ? (
                  <NoteLine
                    label="Mine"
                    value={workout.notes.find((item) => item.position === position)?.body ?? ''}
                    editable
                    maxLength={280}
                    onSave={(body) => void savePersonalNote(position, body)}
                  />
                ) : null}
                <View style={styles.sets}>
                  {group.map((set, index) => {
                    const locked = set.done && !unlocked.has(set.id);
                    return (
                    <View
                      key={set.id}
                      ref={(node) => {
                        setRowRefs.current[set.id] = node;
                      }}
                      style={[styles.setRow, set.done && styles.setRowDone]}>
                      {unit === 'reps' || unit === 'sec' || group.length > 1 ? (
                        <Text style={styles.setIndex}>{index + 1}</Text>
                      ) : null}
                      {unit === 'min' ? (
                        <>
                          <View style={styles.setField}>
                            <Text style={styles.setFieldLabel}>min</Text>
                            <TextInput
                              value={minutesFromSet(set)}
                              keyboardType="number-pad"
                              onChangeText={(raw) => {
                                const digits = raw.replace(/[^\d]/g, '');
                                const minutes = Number.parseInt(digits, 10);
                                if (!digits) {
                                  void patch(set, { durationSec: null, reps: '' });
                                  return;
                                }
                                if (!Number.isFinite(minutes) || minutes < 1) return;
                                void patch(set, {
                                  durationSec: Math.min(86400, minutes * 60),
                                  reps: `${minutes} min`,
                                });
                              }}
                              editable={!locked}
                              style={[styles.setInput, locked && styles.setInputLocked]}
                            />
                          </View>
                          {showOptionalKm ? (
                            <View style={styles.setField}>
                              <Text style={styles.setFieldLabel}>km</Text>
                              <TextInput
                                value={set.distanceKm != null ? String(set.distanceKm) : ''}
                                keyboardType="decimal-pad"
                                onChangeText={(raw) => {
                                  const cleaned = raw.replace(/[^\d.]/g, '');
                                  if (!cleaned) {
                                    void patch(set, { distanceKm: null });
                                    return;
                                  }
                                  const km = Number.parseFloat(cleaned);
                                  if (!Number.isFinite(km) || km < 0) return;
                                  void patch(set, { distanceKm: Math.min(999, km) });
                                }}
                                editable={!locked}
                                style={[styles.setInput, locked && styles.setInputLocked]}
                              />
                            </View>
                          ) : null}
                        </>
                      ) : unit === 'sec' ? (
                        <View style={styles.setField}>
                          <Text style={styles.setFieldLabel}>sec</Text>
                          <TextInput
                            value={secondsFromSet(set)}
                            keyboardType="number-pad"
                            onChangeText={(raw) => {
                              const digits = raw.replace(/[^\d]/g, '');
                              const seconds = Number.parseInt(digits, 10);
                              if (!digits) {
                                void patch(set, { durationSec: null, reps: '' });
                                return;
                              }
                              if (!Number.isFinite(seconds) || seconds < 1) return;
                              void patch(set, {
                                durationSec: Math.min(86400, seconds),
                                reps: `${seconds} s`,
                              });
                            }}
                            editable={!locked}
                            style={[styles.setInput, locked && styles.setInputLocked]}
                          />
                        </View>
                      ) : unit === 'km' ? (
                        <View style={styles.setField}>
                          <Text style={styles.setFieldLabel}>km</Text>
                          <TextInput
                            value={kmFromSet(set)}
                            keyboardType="decimal-pad"
                            onChangeText={(raw) => {
                              const cleaned = raw.replace(/[^\d.]/g, '');
                              if (!cleaned) {
                                void patch(set, { distanceKm: null, reps: '' });
                                return;
                              }
                              const km = Number.parseFloat(cleaned);
                              if (!Number.isFinite(km) || km < 0) return;
                              void patch(set, {
                                distanceKm: Math.min(999, km),
                                reps: `${km} km`,
                              });
                            }}
                            editable={!locked}
                            style={[styles.setInput, locked && styles.setInputLocked]}
                          />
                        </View>
                      ) : unit === 'm' ? (
                        <View style={styles.setField}>
                          <Text style={styles.setFieldLabel}>m</Text>
                          <TextInput
                            value={metresFromSet(set)}
                            keyboardType="number-pad"
                            onChangeText={(raw) => {
                              const digits = raw.replace(/[^\d]/g, '');
                              if (!digits) {
                                void patch(set, { distanceKm: null, reps: '' });
                                return;
                              }
                              const metres = Number.parseInt(digits, 10);
                              if (!Number.isFinite(metres) || metres < 1) return;
                              void patch(set, {
                                distanceKm: Math.min(99.999, metres / 1000),
                                reps: `${metres} m`,
                              });
                            }}
                            editable={!locked}
                            style={[styles.setInput, locked && styles.setInputLocked]}
                          />
                        </View>
                      ) : (
                        <>
                          <View style={styles.setField}>
                            <Text style={styles.setFieldLabel}>{weightUnit}</Text>
                            <TextInput
                              value={weightDraft[set.id] ?? displayWeight(set.weight, weightUnit)}
                              keyboardType="decimal-pad"
                              onChangeText={(weight) => void patch(set, {}, weight)}
                              editable={!locked}
                              style={[styles.setInput, locked && styles.setInputLocked]}
                            />
                          </View>
                          <View style={styles.setField}>
                            <Text style={styles.setFieldLabel} numberOfLines={1}>
                              {targetRepsHint || 'Reps'}
                            </Text>
                            <TextInput
                              value={set.reps}
                              onChangeText={(reps) => void patch(set, { reps })}
                              editable={!locked}
                              style={[styles.setInput, locked && styles.setInputLocked]}
                              placeholder={targetRepsHint || undefined}
                              placeholderTextColor={colors.textDim}
                            />
                          </View>
                        </>
                      )}
                      {set.done ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={locked ? `Edit set ${index + 1}` : `Lock set ${index + 1}`}
                          onPress={() =>
                            setUnlocked((current) => {
                              const next = new Set(current);
                              if (next.has(set.id)) next.delete(set.id);
                              else next.add(set.id);
                              return next;
                            })
                          }
                          hitSlop={8}
                          style={[styles.setEdit, !locked && styles.setEditOn]}>
                          <Text style={[styles.setEditMark, !locked && styles.setEditMarkOn]}>{locked ? '✎' : '🔒'}</Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: set.done }}
                        accessibilityLabel={
                          set.done
                            ? unit === 'min'
                              ? `${exerciseTitle(name)} done`
                              : unit === 'sec'
                                ? `Round ${index + 1} done`
                                : `Set ${index + 1} done`
                            : unit === 'min'
                              ? `Check off ${exerciseTitle(name)}`
                              : unit === 'sec'
                                ? `Check off round ${index + 1}`
                                : `Check off set ${index + 1}`
                        }
                        onPress={() => {
                          void toggleClusterSet(cluster, set, exerciseTitle(name));
                        }}
                        hitSlop={8}
                        style={[styles.setCheck, set.done && styles.setCheckOn]}>
                        <Text style={[styles.setCheckMark, set.done && styles.setCheckMarkOn]}>{set.done ? '✓' : ''}</Text>
                      </Pressable>
                    </View>
                    );
                  })}
                </View>
                {unit === 'reps' ? (
                  <View style={styles.setActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Add set to ${exerciseTitle(name)}`}
                      onPress={() => void addSet(position)}
                      hitSlop={8}>
                      <Text style={styles.swap}>+ Set</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove set from ${exerciseTitle(name)}`}
                      disabled={group.length <= 1}
                      onPress={() => void dropSet(position)}
                      hitSlop={8}>
                      <Text style={[styles.remove, group.length <= 1 && styles.actionDisabled]}>− Set</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          });
          if (cluster.type === 'single') return cards;
          return (
            <View key={`superset-${clusterIndex}`} style={styles.superset}>
              <Text style={styles.supersetLabel}>Superset</Text>
              {cards}
            </View>
          );
        })}
      </ScrollView>
      <View style={[styles.dock, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <TrainButton
          label="Add"
          tone="ghost"
          fill
          compact={narrow}
          disabled={!sessionId || adding}
          onPress={() => void openAddExercise()}
        />
        <TrainButton label="Rest" tone="ghost" fill compact={narrow} onPress={() => setRestOpen(true)} />
        {remix ? (
          <TrainButton
            label="Remix"
            tone="ghost"
            fill
            compact={narrow}
            disabled={remixing || !sessionId}
            onPress={confirmRemix}
          />
        ) : null}
        <TrainButton
          label="Finish"
          fill
          compact={narrow}
          disabled={finishing || !sessionId}
          onPress={() => void askFinish()}
        />
      </View>
      <Sheet visible={addOpen} title="Add exercise" onClose={() => setAddOpen(false)}>
        <View style={styles.addSheet}>
          <Field value={addQuery} onChangeText={setAddQuery} placeholder="Search exercises" editable={!adding} />
          <ScrollView style={styles.addList} keyboardShouldPersistTaps="handled">
            {addResults.map((exercise) => (
              <Pressable
                key={exercise.id}
                accessibilityRole="button"
                disabled={adding}
                onPress={() => void addExerciseToSession(exercise)}
                style={styles.addRow}>
                <Text style={styles.addName} numberOfLines={1}>
                  {exerciseTitle(exercise.name)}
                </Text>
                <Text style={styles.addMeta} numberOfLines={1}>
                  {[exercise.bodyPart, exercise.equipment].filter(Boolean).join(' · ')}
                </Text>
              </Pressable>
            ))}
            {addResults.length === 0 ? <Text style={styles.addEmpty}>No matches</Text> : null}
          </ScrollView>
        </View>
      </Sheet>
      <Sheet visible={restOpen} title="Rest" onClose={() => setRestOpen(false)}>
        <View style={styles.restPicker}>
          <View style={styles.durations}>
            {REST_TIMES.map((seconds) => (
              <TrainButton
                key={seconds}
                label={clock(seconds)}
                tone={seconds === restSeconds ? 'accent' : 'ghost'}
                fill
                onPress={() => setRestSeconds(seconds)}
              />
            ))}
          </View>
          <ModeButton label="Rest" detail="" onPress={() => beginRest('off')} />
          <ModeButton label="Quiz" detail={scoreBits(findScore(myScores, 'quiz', restSeconds), findScore(topScores, 'quiz', restSeconds))} onPress={() => beginRest('quiz')} />
          <ModeButton
            label="Memory"
            detail={scoreBits(findScore(myScores, 'memory', restSeconds), findScore(topScores, 'memory', restSeconds))}
            onPress={() => beginRest('memory')}
          />
        </View>
      </Sheet>
      <AppModal visible={resting && !rest.minimized} transparent animationType="fade" onRequestClose={() => finishRestRef.current()}>
        <View style={styles.restBackdrop}>
          <View style={styles.restCard}>
            <Text style={styles.timer}>{clock(remaining)}</Text>
            {rest.extra === 'quiz' || rest.extra === 'memory' ? (
              <Text style={styles.liveScore}>
                {['Score ' + rest.score, activeBest ? `Best ${activeBest}` : '', activeTop ? `Top ${activeTop}` : ''].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            {resting && rest.extra === 'quiz' ? <RestQuiz key={rest.endsAt ?? 0} onScore={onGameScore} /> : null}
            {resting && rest.extra === 'memory' ? <RestMemory key={rest.endsAt ?? 0} onScore={onGameScore} /> : null}
            <TrainButton label="Minimize" tone="ghost" onPress={rest.minimize} />
            <TrainButton label="Skip" tone="ghost" onPress={() => finishRestRef.current()} />
          </View>
        </View>
      </AppModal>
      <AppModal visible={setPrompt} transparent animationType="fade" onRequestClose={() => setSetPrompt(false)}>
        <Pressable style={styles.promptBackdrop} onPress={() => setSetPrompt(false)}>
          <Pressable style={styles.promptCard} onPress={() => undefined}>
            <TrainButton
              label="Rest"
              fill
              onPress={() => {
                setSetPrompt(false);
                requestAnimationFrame(() => setRestOpen(true));
              }}
            />
            <TrainButton label="Close" tone="ghost" fill onPress={() => setSetPrompt(false)} />
          </Pressable>
        </Pressable>
      </AppModal>
      <Sheet visible={scoreOpen} title="Score" onClose={() => setScoreOpen(false)}>
        <View style={styles.scoreBlock}>
          <View style={styles.scores}>
            {Array.from({ length: 10 }, (_, index) => index + 1).map((score) => (
              <Pressable
                key={score}
                accessibilityRole="button"
                accessibilityLabel={`Score ${score}`}
                disabled={finishing}
                onPress={() => void complete(score)}
                style={styles.score}>
                <Text style={styles.scoreValue}>{score}</Text>
              </Pressable>
            ))}
          </View>
          <TrainButton label="Skip" tone="ghost" disabled={finishing} onPress={() => void complete(null)} />
        </View>
      </Sheet>
      <Sheet visible={saveOpen} title="Save" onClose={() => setSaveOpen(false)}>
        <View style={styles.saveForm}>
          {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}
          <Field value={saveName} onChangeText={setSaveName} placeholder="Workout name" editable={!saving} />
          <Segmented
            value={saveVisibility}
            options={visibilityOptions.map((item) => ({ value: item.value, label: item.label }))}
            onChange={(next) => {
              if (!saving) setSaveVisibility(next);
            }}
          />
          {saveVisibility === 'people' ? (
            <View style={styles.people}>
              {people.map((person) => {
                const on = savePeople.includes(person.id);
                return (
                  <Choice
                    key={person.id}
                    label={person.name}
                    active={on}
                    onPress={() => {
                      if (saving) return;
                      setSavePeople((current) => (on ? current.filter((id) => id !== person.id) : [...current, person.id]));
                    }}
                  />
                );
              })}
            </View>
          ) : null}
          <TrainButton label={saving ? 'Saving' : 'Save'} fill disabled={saving || saveName.trim().length === 0} onPress={() => void saveRemix()} />
        </View>
      </Sheet>
      <ExerciseDetail exerciseId={detailId} library={library} onClose={() => setDetailId(null)} />
    </TrainPage>
  );
}

function ModeButton({ label, detail, onPress }: { label: string; detail: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.modeButton}>
      <Text style={styles.modeLabel}>{label}</Text>
      {detail ? <Text style={styles.modeDetail}>{detail}</Text> : null}
    </Pressable>
  );
}

function RestQuiz({ onScore }: { onScore: (score: number) => void }) {
  const deck = useMemo(() => shuffledRestQuiz(Date.now()), []);
  const [cursor, setCursor] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [correct, setCorrect] = useState(0);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quiz = deck[cursor] ?? deck[0];

  useEffect(
    () => () => {
      if (wait.current) clearTimeout(wait.current);
    },
    [],
  );

  if (!quiz) return null;

  function choose(index: number) {
    if (pick !== null || !quiz) return;
    setPick(index);
    if (index === quiz.answer) {
      const next = correct + 1;
      setCorrect(next);
      onScore(next);
    }
    wait.current = setTimeout(() => {
      setCursor((current) => (current + 1) % deck.length);
      setPick(null);
    }, 700);
  }

  return (
    <View style={styles.quiz}>
      <Text style={styles.quizPrompt}>{quiz.prompt}</Text>
      <View style={styles.quizChoices}>
        {quiz.choices.map((choice, index) => {
          const wrong = pick === index && index !== quiz.answer;
          const right = pick !== null && index === quiz.answer;
          return (
            <Pressable
              key={`${quiz.id}-${choice}`}
              disabled={pick !== null}
              onPress={() => choose(index)}
              style={[styles.quizChoice, right && styles.quizChoiceOn, wrong && styles.quizChoiceNo]}>
              <Text style={styles.quizChoiceLabel}>{choice}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const MEMORY_TILES = ['#3d8f6e', '#4a90b8', '#b07cc6', '#c9b458', '#d17a55', '#6a8caf', '#8f6b4a', '#5e9a86', '#a35d6a'];
const MEMORY_LETTERS = 'ABCDEFGHI';

function RestMemory({ onScore }: { onScore: (score: number) => void }) {
  const sequence = useMemo(() => {
    let n = (Date.now() % 2147483646) + 1;
    return Array.from({ length: 12 }, () => {
      n = (n * 48271) % 2147483647;
      return n % MEMORY_TILES.length;
    });
  }, []);
  const [step, setStep] = useState(1);
  const [phase, setPhase] = useState<'ready' | 'watch' | 'input'>('watch');
  const [lit, setLit] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [mark, setMark] = useState<'right' | 'wrong' | null>(null);

  useEffect(() => {
    if (phase !== 'watch') return undefined;
    const seq = sequence.slice(0, step);
    let tick = 0;
    const timer = setInterval(() => {
      const place = Math.floor(tick / 2);
      if (place >= seq.length) {
        setLit(null);
        setProgress(0);
        setPhase('input');
        clearInterval(timer);
        return;
      }
      setLit(tick % 2 === 0 ? (seq[place] ?? null) : null);
      tick += 1;
    }, 340);
    return () => clearInterval(timer);
  }, [phase, sequence, step]);

  function press(tile: number) {
    if (phase !== 'input') return;
    if (tile !== sequence[progress]) {
      setLit(null);
      setProgress(0);
      setMark('wrong');
      setPhase('ready');
      return;
    }
    const next = progress + 1;
    setLit(tile);
    if (next < step) {
      setProgress(next);
      return;
    }
    setLit(null);
    setProgress(0);
    setMark('right');
    onScore(step);
    setStep((current) => (current >= sequence.length ? 1 : current + 1));
    setPhase('ready');
  }

  const patternLabel = phase === 'watch' ? 'Watching…' : phase === 'input' ? 'Your turn' : 'Show pattern';

  return (
    <View style={styles.memory}>
      <View style={styles.memoryHead}>
        {mark === 'right' ? <Text style={styles.memoryRight}>Right</Text> : null}
        {mark === 'wrong' ? <Text style={styles.memoryWrong}>Wrong</Text> : null}
        <TrainButton
          label={patternLabel}
          tone="ghost"
          fill
          disabled={phase !== 'ready'}
          onPress={() => {
            setMark(null);
            setProgress(0);
            setPhase('watch');
          }}
        />
      </View>
      <View style={styles.memoryGrid}>
        {MEMORY_TILES.map((color, index) => {
          const on = lit === index;
          const letter = MEMORY_LETTERS[index] ?? '';
          return (
            <Pressable
              key={color}
              disabled={phase !== 'input'}
              onPress={() => press(index)}
              accessibilityRole="button"
              accessibilityLabel={`Square ${letter}`}
              style={[styles.tile, { backgroundColor: on ? color : colors.bgHover }, on && styles.tileOn]}>
              <Text style={[styles.tileLetter, { color: on ? '#121213' : color }]}>{letter}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.pips}>
        {Array.from({ length: step }, (_, index) => (
          <View key={index} style={[styles.pip, index < progress && phase === 'input' && styles.pipOn]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pageHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pageTitle: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '700' },
  pageActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pageBack: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  scroll: { flex: 1 },
  scrollContent: { gap: 10, paddingBottom: 12 },
  emptySession: { gap: 12, paddingVertical: 28, alignItems: 'stretch' },
  emptyTitle: { color: colors.textMuted, fontSize: 15, fontWeight: '600' },
  addSheet: { gap: 12, maxHeight: 420 },
  addList: { maxHeight: 340 },
  addRow: {
    gap: 2,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  addName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  addMeta: { color: colors.textMuted, fontSize: 12 },
  addEmpty: { color: colors.textMuted, fontSize: 13, paddingVertical: 16 },
  superset: {
    gap: 8,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    padding: 8,
  },
  supersetLabel: { color: colors.accent, fontSize: 12, fontWeight: '800', paddingHorizontal: 4 },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  compactRowDone: { backgroundColor: colors.accentSoft },
  compactBody: { flex: 1, minWidth: 0, gap: 6 },
  compactCopy: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  compactName: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15, fontWeight: '700' },
  compactMeta: { color: colors.textMuted, fontSize: 13, fontWeight: '700', flexShrink: 0 },
  compactActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  exercise: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  exerciseHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exerciseCopy: { flex: 1, gap: 1 },
  exerciseName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  exerciseMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  exerciseMeta: { color: colors.textMuted, fontSize: 12 },
  swap: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  remove: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  actionDisabled: { opacity: 0.35 },
  setActions: { flexDirection: 'row', gap: 16, marginTop: 8 },
  sets: { gap: 4 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.sm, paddingVertical: 2, paddingHorizontal: 2 },
  setRowDone: { backgroundColor: colors.accentSoft },
  setIndex: { width: 16, color: colors.textDim, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  setField: {
    flex: 1,
    minWidth: 0,
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    paddingHorizontal: 8,
  },
  setFieldLabel: { color: colors.textDim, fontSize: 11, fontWeight: '700', flexShrink: 0, maxWidth: '70%' },
  setInput: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15, fontWeight: '700', paddingVertical: 4 },
  setInputLocked: { color: colors.textMuted },
  setEdit: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setEditOn: { borderColor: colors.accent },
  setEditMark: { color: colors.textMuted, fontSize: 14, fontWeight: '800' },
  setEditMarkOn: { color: colors.accent },
  setCheck: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  setCheckOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  setCheckMark: { color: 'transparent', fontSize: 16, fontWeight: '800' },
  setCheckMarkOn: { color: colors.bg },
  dock: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  restPicker: { gap: 10, paddingBottom: 8 },
  durations: { flexDirection: 'row', gap: 8 },
  modeButton: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  modeLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  modeDetail: { color: colors.textMuted, fontSize: 12, fontWeight: '700' },
  restBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(7, 10, 14, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  restCard: { width: '100%', maxWidth: 560, alignItems: 'center', gap: 16 },
  timer: { color: colors.text, fontSize: 72, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  liveScore: { color: colors.textMuted, fontSize: 16, fontWeight: '700' },
  promptBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(7, 10, 14, 0.55)', padding: 24 },
  promptCard: {
    width: 280,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.bgCard,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  quiz: { width: '100%', gap: 10 },
  quizPrompt: { color: colors.text, fontSize: 18, fontWeight: '700' },
  quizChoices: { gap: 8 },
  quizChoice: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  quizChoiceOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  quizChoiceNo: { borderColor: colors.danger, backgroundColor: colors.dangerBg },
  quizChoiceLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
  memory: { width: '100%', gap: 10 },
  memoryHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memoryRight: { color: colors.accent, fontSize: 14, fontWeight: '800' },
  memoryWrong: { color: colors.danger, fontSize: 14, fontWeight: '800' },
  memoryGrid: { flexDirection: 'row', flexWrap: 'nowrap', gap: 6 },
  tile: { flex: 1, minWidth: 0, height: 64, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  tileOn: { transform: [{ scale: 1.04 }] },
  tileLetter: { fontSize: 16, fontWeight: '800' },
  pips: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, minHeight: 8 },
  pip: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  pipOn: { backgroundColor: colors.accent },
  scoreBlock: { gap: 12, paddingBottom: 8 },
  scores: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  score: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreValue: { color: colors.text, fontSize: 14, fontWeight: '700' },
  saveForm: { gap: 12, paddingBottom: 8 },
  saveError: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  detail: { gap: 16, paddingTop: 4, paddingBottom: 24 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  credit: { color: colors.textDim, fontSize: 12 },
});

function ExerciseDetail({
  exerciseId,
  library,
  onClose,
}: {
  exerciseId: string | null;
  library: LibraryExercise[];
  onClose: () => void;
}) {
  const exercise = library.find((item) => item.id === exerciseId) ?? null;
  const facts = exercise ? exerciseFacts(exercise) : [];
  const credit = !exercise
    ? ''
    : exercise.source === 'exercisedb'
      ? 'AscendAPI'
      : exercise.source === 'wger'
        ? `CC BY-SA${exercise.licenseAuthor ? ` · ${exercise.licenseAuthor}` : ''}`
        : '';
  return (
    <Sheet visible={exerciseId !== null} title={exercise ? exerciseTitle(exercise.name) : 'Exercise'} wide onClose={onClose}>
      {exercise ? (
        <View style={styles.detail}>
          {exercise.mediaUrls.length > 0 ? <MediaGallery urls={exercise.mediaUrls} name={exercise.name} /> : null}
          {facts.length > 0 ? (
            <View style={styles.pills}>
              {facts.map((fact) => (
                <Pill key={fact} label={fact} />
              ))}
            </View>
          ) : null}
          <ExerciseSteps instructions={exercise.instructions} />
          {credit ? <Text style={styles.credit}>{credit}</Text> : null}
        </View>
      ) : null}
    </Sheet>
  );
}
