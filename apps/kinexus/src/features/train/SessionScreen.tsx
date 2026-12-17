import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter, type Href } from 'expo-router';

import {
  applyLoggedSets,
  canCreateShared,
  canPublishTrainGlobal,
  clusterExercises,
  defaultTrackingTargets,
  exerciseMatchesRemixCategory,
  exerciseSearchScore,
  filterExerciseLibraryPrefs,
  forTimeResult,
  forTimeRound,
  formatElapsed,
  formatTrackingTarget,
  generateFromCategoryMix,
  getRemixDefaultsForCategory,
  inferTracking,
  isDurationTarget,
  moveWithinClusters,
  nextSimilarExercise,
  normalizeSupersets,
  parseElapsed,
  parseRemixSplit,
  parseWeight,
  REMIX_CATEGORIES,
  remixCategoryOf,
  sessionHasLoggedSets,
  shuffledRestQuiz,
  sortFavouritesFirst,
  startIntervalRun,
  TARGET_UNITS,
  targetUnitFrom,
  targetUnitLabel,
  toStoredKg,
  trackingToUnit,
  trackingTypeFrom,
  unitToTracking,
  type ExerciseCluster,
  type ExerciseLibraryShow,
  type RemixCategory,
  type RestExtra,
  type TargetUnit,
  type TrackingType,
} from '@kinexus/domain';

import { Sheet } from '@/src/features/meals/meals-kit';
import { AppModal } from '@/src/features/shell/AppModal';
import { FilterBar, FilterDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { useRestTimer } from '@/src/features/train/rest-timer-context';
import { IntervalTimer, primeIntervalAudio, type IntervalJob } from '@/src/features/train/IntervalTimer';
import {
  abandonEmptyOpenSessions,
  abandonWorkoutSession,
  addSessionSet,
  appendSessionExercise,
  attachWorkoutToPlanDay,
  changeSessionExerciseUnit,
  createWorkout,
  displayWeight,
  favouriteExercise,
  finishSession,
  linkSessionWorkout,
  loadBestForTime,
  loadExerciseTrackingPrefs,
  loadFavouriteExerciseIds,
  loadHiddenExerciseIds,
  loadLibrary,
  loadLiveSession,
  loadMyRestScores,
  loadRecords,
  loadRestTops,
  loadWorkoutById,
  loadWorkouts,
  openSession,
  prepareToStartWorkout,
  removeSessionExercise,
  removeSessionSet,
  reorderSessionExercises,
  replaceSessionExercise,
  rewriteSessionExercises,
  saveRestBest,
  saveWorkout,
  saveWorkoutRating,
  saveWorkoutToLibrary,
  saveWorkoutUserNotes,
  setSessionSupersets,
  unfavouriteExercise,
  updateSet,
  upsertExerciseTrackingPref,
  weightLabel,
  type LibraryExercise,
  type LiveSession,
  type RestGame,
  type RestGameScore,
  type SessionSet,
  type WorkoutDraft,
  type WorkoutExercise,
} from '@/src/features/train/api';
import { cascadeSetEdits, prefillOpenSetsFromCompleted } from '@/src/features/train/cascade-set-edits';
import { SessionClockBar, useSessionClock, type LiveTiming } from '@/src/features/train/SessionClockBar';
import { chooseResumeOrStartNew, confirmAction } from '@/src/features/train/confirm';
import { clock, exerciseFacts, exerciseTitle } from '@/src/features/train/format';
import {
  clearSessionFocusSetId,
  loadSessionFocusSetId,
  saveSessionFocusSetId,
} from '@/src/features/train/session-focus';
import { useCreator } from '@/src/features/creators/use-creator';
import { invalidateTrainBurnQueries } from '@/src/features/nutrition/use-nutrition';
import { Badge, Choice, EffortBadge, ExerciseSteps, Field, MediaGallery, NoteLine, Pill, Segmented, TrainButton, TrainPage } from '@/src/features/train/ui';
import { ErrorBanner } from '@/src/features/shell/states';
import { colors, radius } from '@/src/features/shell/theme';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import { useUnits } from '@/src/lib/use-units';
import { useBackLink } from '@/src/lib/navigation';

const REST_TIMES = [60, 90, 120] as const;

/** What the exercise picker sheet is choosing for. */
type PickMode =
  | { kind: 'add' }
  | { kind: 'swap'; position: number }
  | { kind: 'superset'; position: number };

function newSupersetId(): string {
  return `ss-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const BASE_VISIBILITY = [
  { value: 'private', label: 'Only me' },
  { value: 'household', label: 'Household' },
  { value: 'people', label: 'People' },
] as const;

function templateSignature(workout: WorkoutDraft): string {
  return [...workout.exercises]
    .sort((a, b) => a.position - b.position)
    .map(
      (exercise) =>
        `${exercise.position}:${exercise.exerciseId ?? ''}${exercise.supersetId ? `+${exercise.supersetId}` : ''}`,
    )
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
    if (!ids.has(set.position)) ids.set(set.position, `${set.exerciseId ?? ''}${set.supersetId ? `+${set.supersetId}` : ''}`);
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
    format: 'standard',
    timeCapSec: null,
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
  const queryClient = useQueryClient();
  const { weightUnit } = useUnits();
  const creator = useCreator();
  const userId = user && !user.isDevBypass ? user.id : null;
  const canSave = canCreateShared(role);
  const [sets, setSets] = useState<SessionSet[]>([]);
  const [weightDraft, setWeightDraft] = useState<Record<string, string>>({});
  /** Ticked sets are locked; ids here were reopened with the edit button. */
  const [unlocked, setUnlocked] = useState<Set<string>>(() => new Set());
  const writeChains = useRef(new Map<string, Promise<void>>());
  const setsRef = useRef(sets);
  setsRef.current = sets;

  /** Serialise writes per set so a slow earlier keystroke can't land after a later one. */
  function queueSetWrite(setId: string, write: () => Promise<void>): Promise<void> {
    const previous = writeChains.current.get(setId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(write);
    writeChains.current.set(setId, next);
    return next.catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Could not save set');
    });
  }

  function commitSets(next: SessionSet[]) {
    setsRef.current = next;
    setSets(next);
  }

  /** Align open rows with the latest completed values and persist any changes. */
  function syncOpenSetsFromCompleted(source: SessionSet[]): SessionSet[] {
    const next = prefillOpenSetsFromCompleted(source);
    const changed = next.filter((item, index) => {
      const prev = source[index];
      return (
        prev != null &&
        (item.weight !== prev.weight ||
          item.reps !== prev.reps ||
          item.durationSec !== prev.durationSec ||
          item.distanceKm !== prev.distanceKm)
      );
    });
    commitSets(next);
    if (changed.length > 0) {
      void Promise.all(
        changed.map((item) =>
          queueSetWrite(item.id, () =>
            updateSet(item.id, {
              weight: item.weight,
              reps: item.reps,
              durationSec: item.durationSec,
              distanceKm: item.distanceKm,
            }),
          ),
        ),
      );
    }
    return next;
  }

  useEffect(() => {
    setWeightDraft({});
  }, [weightUnit]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [workout, setWorkout] = useState<WorkoutDraft | null>(null);
  const [liveTiming, setLiveTiming] = useState<LiveTiming | null>(null);
  const format = workout?.format ?? 'standard';
  const forTime = format === 'for_time';
  const timeCapSec = forTime ? (workout?.timeCapSec ?? null) : null;
  const sessionClock = useSessionClock(sessionId, liveTiming, format);
  const [bestSec, setBestSec] = useState<number | null>(null);
  const [finishTime, setFinishTime] = useState('');
  /** Clock was running when the finish sheet opened; resume if the sheet is dismissed. */
  const resumeOnCloseRef = useRef(false);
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
  const [intervalJob, setIntervalJob] = useState<IntervalJob | null>(null);
  const [library, setLibrary] = useState<LibraryExercise[]>([]);
  const [offered, setOffered] = useState<Record<number, string[]>>({});
  const [detailId, setDetailId] = useState<string | null>(null);
  const [mode, setMode] = useState<'full' | 'compact'>('full');
  const [scoreOpen, setScoreOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [finishSaveAsOpen, setFinishSaveAsOpen] = useState(false);
  const [finishLibraryChoice, setFinishLibraryChoice] = useState<'update' | 'saveAs' | 'sessionOnly' | null>(
    null,
  );
  const [finishSaveAsName, setFinishSaveAsName] = useState('');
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
  const [pickMode, setPickMode] = useState<PickMode>({ kind: 'add' });
  const [addQuery, setAddQuery] = useState('');
  const [addMuscle, setAddMuscle] = useState<'' | RemixCategory>('');
  const [addShow, setAddShow] = useState<ExerciseLibraryShow>('all');
  const [favouriteIds, setFavouriteIds] = useState<Set<string>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [trackingPrefs, setTrackingPrefs] = useState<Map<string, TargetUnit>>(() => new Map());
  const [unitPick, setUnitPick] = useState<{
    position: number;
    exerciseId: string | null;
    name: string;
    unit: TargetUnit;
  } | null>(null);
  const [unitScope, setUnitScope] = useState<'workout' | 'library'>('workout');
  const [unitBusy, setUnitBusy] = useState(false);
  const [menuPosition, setMenuPosition] = useState<number | null>(null);
  const { openMenu: addFilterMenu, toggleMenu: toggleAddFilter, pick: pickAddFilter } = useFilterMenus();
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

  useEffect(() => {
    if (!userId) {
      setFavouriteIds(new Set());
      setHiddenIds(new Set());
      setTrackingPrefs(new Map());
      return;
    }
    let cancelled = false;
    Promise.all([
      loadFavouriteExerciseIds(userId),
      loadHiddenExerciseIds(userId),
      loadExerciseTrackingPrefs(userId),
    ])
      .then(([favourites, hidden, prefs]) => {
        if (cancelled) return;
        setFavouriteIds(new Set(favourites));
        setHiddenIds(new Set(hidden));
        setTrackingPrefs(new Map(prefs.map((row) => [row.exerciseId, row.targetUnit])));
      })
      .catch(() => {
        if (cancelled) return;
        setFavouriteIds(new Set());
        setHiddenIds(new Set());
        setTrackingPrefs(new Map());
      });
    return () => {
      cancelled = true;
    };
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
          syncOpenSetsFromCompleted(live.sets);
          setLiveTiming({
            startedAt: live.startedAt,
            clockStartedAt: live.clockStartedAt,
            pausedAt: live.pausedAt,
            pausedMs: live.pausedMs,
          });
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
        syncOpenSetsFromCompleted(opened.sets);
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

  const slotMembers = useMemo(
    () => groups.map(([, group]) => ({ supersetId: group[0]?.supersetId ?? null })),
    [groups],
  );
  const clusters = useMemo(() => clusterExercises(slotMembers), [slotMembers]);

  /** Session positions of the cluster that holds this slot (just the slot when single). */
  function clusterPositions(position: number): { positions: number[]; supersetId: string | null } {
    const slot = groups.findIndex(([item]) => item === position);
    const cluster = clusters.find((item) => item.indices.includes(slot));
    if (!cluster || cluster.type === 'single') return { positions: [position], supersetId: null };
    return {
      positions: cluster.indices.flatMap((index) => (groups[index] ? [groups[index][0]] : [])),
      supersetId: slotMembers[slot]?.supersetId ?? null,
    };
  }

  /** Next slot after this slot's cluster, if any. */
  function slotAfterCluster(position: number): number | null {
    const { positions } = clusterPositions(position);
    const last = positions[positions.length - 1];
    const at = groups.findIndex(([item]) => item === last);
    return groups[at + 1]?.[0] ?? null;
  }

  const remix = parseRemixSplit(workout?.splitId);
  const remixDirty = Boolean(remix) && savedSignature !== exerciseSignature(sets);

  const swapSourceId =
    pickMode.kind === 'swap' ? (groups.find(([item]) => item === pickMode.position)?.[1][0]?.exerciseId ?? null) : null;
  const swapCategory = useMemo(() => {
    const source = swapSourceId ? library.find((exercise) => exercise.id === swapSourceId) : undefined;
    return source ? remixCategoryOf(source) : null;
  }, [library, swapSourceId]);

  const slotName = (position: number) =>
    exerciseTitle(groups.find(([item]) => item === position)?.[1][0]?.exerciseName ?? 'Exercise');
  const pickAnchorName = pickMode.kind === 'add' ? '' : slotName(pickMode.position);
  const pickNextPosition = pickMode.kind === 'superset' ? slotAfterCluster(pickMode.position) : null;
  const pickNextName = pickNextPosition == null ? '' : slotName(pickNextPosition);
  const pickTitle =
    pickMode.kind === 'swap' ? `Swap ${pickAnchorName}` : pickMode.kind === 'superset' ? 'Superset with…' : 'Add exercise';

  const addResults = useMemo(() => {
    const query = addQuery.trim();
    const taken = new Set(sets.flatMap((set) => (set.exerciseId ? [set.exerciseId] : [])));
    const similar = (exercise: LibraryExercise) =>
      swapCategory ? exerciseMatchesRemixCategory(exercise, swapCategory) : false;
    const pool = filterExerciseLibraryPrefs(
      library.filter((exercise) => exercise.status === 'active' && !exercise.mergedInto),
      { hiddenIds, favouriteIds, show: addShow },
    );
    const scored = pool
      .filter((exercise) => !addMuscle || exerciseMatchesRemixCategory(exercise, addMuscle))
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
        return score == null ? null : { exercise, score, similar: similar(exercise) };
      })
      .filter((row): row is { exercise: LibraryExercise; score: number; similar: boolean } => Boolean(row))
      .filter((row) => !taken.has(row.exercise.id))
      .sort(
        (a, b) =>
          (query ? 0 : Number(b.similar) - Number(a.similar)) ||
          b.score - a.score ||
          Number(b.similar) - Number(a.similar) ||
          a.exercise.name.localeCompare(b.exercise.name),
      );
    const limit = query || addMuscle || addShow !== 'all' ? 60 : 30;
    const sliced = scored.slice(0, limit).map((row) => row.exercise);
    return addShow === 'all' ? sortFavouritesFirst(sliced, favouriteIds) : sliced;
  }, [addMuscle, addQuery, addShow, favouriteIds, hiddenIds, library, sets, swapCategory]);

  async function toggleFavouriteExercise(exerciseId: string) {
    if (!userId) return;
    const isFavourite = favouriteIds.has(exerciseId);
    setFavouriteIds((current) => {
      const next = new Set(current);
      if (isFavourite) next.delete(exerciseId);
      else next.add(exerciseId);
      return next;
    });
    try {
      if (isFavourite) await unfavouriteExercise({ exerciseId, userId });
      else await favouriteExercise({ exerciseId, userId });
    } catch (err: unknown) {
      setFavouriteIds((current) => {
        const next = new Set(current);
        if (isFavourite) next.add(exerciseId);
        else next.delete(exerciseId);
        return next;
      });
      setError(err instanceof Error ? err.message : 'Could not update favourite');
    }
  }

  async function openAddExercise(mode: PickMode = { kind: 'add' }) {
    setPickMode(mode);
    setAddOpen(true);
    setAddQuery('');
    setAddMuscle('');
    setAddShow('all');
    setError(null);
    try {
      const catalog = await ensureLibrary();
      if (mode.kind === 'swap') {
        const sourceId = groups.find(([item]) => item === mode.position)?.[1][0]?.exerciseId;
        const source = sourceId ? catalog.find((exercise) => exercise.id === sourceId) : undefined;
        const category = source ? remixCategoryOf(source) : null;
        setAddMuscle(category ?? '');
      }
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
      const preferred = trackingPrefs.get(exercise.id);
      const targetUnit =
        preferred ??
        inferTracking({
          name: exercise.name,
          category: category ?? exercise.category,
          canonicalKey: exercise.canonicalKey,
          instructions: exercise.instructions,
        });
      const trackingDefaults = defaultTrackingTargets(targetUnit);
      const repsDefaults = getRemixDefaultsForCategory(category ?? 'Full Body');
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
        targetUnit,
        targetSets: targetUnit === 'reps' ? repsDefaults.sets : trackingDefaults.targetSets,
        targetReps:
          targetUnit === 'reps'
            ? loaded[exercise.id]?.lastReps?.trim() || repsDefaults.reps
            : trackingDefaults.targetReps,
        targetDurationSec: trackingDefaults.targetDurationSec,
        targetDistanceKm: trackingDefaults.targetDistanceKm,
        lastWeight: targetUnit === 'reps' ? (loaded[exercise.id]?.lastWeight ?? '') : '',
        supersetId: await supersetIdFor(pickMode),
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

  async function applySessionUnit(nextUnit: TargetUnit) {
    if (!unitPick || !sessionId || unitBusy) return;
    const ownsWorkout = Boolean(workout?.id && workout.createdBy === userId);
    setUnitBusy(true);
    setError(null);
    try {
      const result = await changeSessionExerciseUnit({
        sessionId,
        position: unitPick.position,
        targetUnit: nextUnit,
        workoutId: workout?.id,
        updateWorkout: ownsWorkout,
      });
      setSets(result.sets);
      if (workout) {
        setWorkout({
          ...workout,
          exercises: workout.exercises.map((exercise) =>
            exercise.position === unitPick.position
              ? {
                  ...exercise,
                  tracking: result.targets.tracking,
                  targetUnit: result.targets.targetUnit,
                  targetSets: result.targets.targetSets,
                  targetReps: result.targets.targetReps,
                  targetDurationSec: result.targets.targetDurationSec,
                  targetDistanceKm: result.targets.targetDistanceKm,
                  targetRestSec: null,
                  targetWeight: null,
                }
              : exercise,
          ),
        });
      }
      if (unitScope === 'library' && unitPick.exerciseId && userId) {
        const exerciseId = unitPick.exerciseId;
        setTrackingPrefs((current) => {
          const next = new Map(current);
          next.set(exerciseId, nextUnit);
          return next;
        });
        await upsertExerciseTrackingPref({ exerciseId, userId, targetUnit: nextUnit });
      }
      setUnitPick(null);
      setUnitScope('workout');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not change tracking');
    } finally {
      setUnitBusy(false);
    }
  }

  /** Superset id a new exercise should join; starts one on the anchor when needed. */
  async function supersetIdFor(mode: PickMode): Promise<string | null> {
    if (mode.kind !== 'superset' || !sessionId) return null;
    const current = clusterPositions(mode.position);
    if (current.supersetId) return current.supersetId;
    const id = newSupersetId();
    await setSessionSupersets({ sessionId, positions: [mode.position], supersetId: id });
    return id;
  }

  async function pickExercise(exercise: LibraryExercise) {
    if (pickMode.kind === 'swap') {
      const group = groups.find(([item]) => item === pickMode.position)?.[1];
      if (!group || adding) return;
      setAdding(true);
      try {
        await swapSlotTo(pickMode.position, group, exercise);
        setAddOpen(false);
        setAddQuery('');
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Could not swap exercise');
      } finally {
        setAdding(false);
      }
      return;
    }
    await addExerciseToSession(exercise);
  }

  /** Join this slot's cluster with the cluster right after it. */
  async function pairWithNext(position: number) {
    const next = slotAfterCluster(position);
    if (!sessionId || next == null || adding) return;
    setAdding(true);
    setError(null);
    try {
      const mine = clusterPositions(position);
      const theirs = clusterPositions(next);
      const id = mine.supersetId ?? theirs.supersetId ?? newSupersetId();
      const nextSets = await setSessionSupersets({
        sessionId,
        positions: [...mine.positions, ...theirs.positions],
        supersetId: id,
      });
      setSets(nextSets);
      setAddOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not make superset');
    } finally {
      setAdding(false);
    }
  }

  /** Take one exercise out of its superset; it drops in right after the group. */
  async function unlinkFromSuperset(position: number) {
    if (!sessionId) return;
    setError(null);
    try {
      const { positions } = clusterPositions(position);
      if (positions.length <= 2) {
        setSets(await setSessionSupersets({ sessionId, positions, supersetId: null }));
        return;
      }
      let nextSets = await setSessionSupersets({ sessionId, positions: [position], supersetId: null });
      const last = positions[positions.length - 1];
      if (last !== position && last != null) {
        const order = groups.map(([item]) => item).filter((item) => item !== position);
        order.splice(order.indexOf(last) + 1, 0, position);
        nextSets = await reorderSessionExercises({ sessionId, order });
      }
      setSets(nextSets);
      setOffered({});
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not unlink exercise');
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

  /** Slot order after moving, keeping supersets together; null when it can't move. */
  function movedOrder(position: number, direction: -1 | 1): number[] | null {
    const slot = groups.findIndex(([item]) => item === position);
    const order = moveWithinClusters(slotMembers, slot, direction);
    return order ? order.flatMap((index) => (groups[index] ? [groups[index][0]] : [])) : null;
  }

  async function moveExercise(position: number, direction: -1 | 1) {
    const order = movedOrder(position, direction);
    if (!sessionId || !order) return;
    setError(null);
    try {
      const nextSets = await reorderSessionExercises({ sessionId, order });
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
      syncOpenSetsFromCompleted(nextSets);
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
    const current = setsRef.current;
    const latest = current.find((item) => item.id === set.id) ?? set;
    let weight = next.weight ?? latest.weight;
    if (weightDisplay !== undefined) {
      const trimmed = weightDisplay.trim();
      if (!trimmed) weight = '';
      else {
        const parsed = parseWeight(trimmed);
        if (parsed == null) {
          // Keep in-progress decimals (e.g. "12.") in the draft without writing yet.
          setWeightDraft((draft) => ({ ...draft, [latest.id]: weightDisplay }));
          return;
        }
        weight = String(toStoredKg(parsed, weightUnit));
      }
    }
    const updated = { ...latest, ...next, weight };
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

    const nextSets = cascadeValues
      ? cascadeSetEdits(current, latest.id, valuePatch).map((item) => (item.id === latest.id ? updated : item))
      : current.map((item) => (item.id === latest.id ? updated : item));
    commitSets(nextSets);

    if (weightDisplay !== undefined) {
      setWeightDraft((draft) => {
        const nextDraft = { ...draft, [latest.id]: weightDisplay };
        for (const item of nextSets) {
          if (item.id === latest.id) continue;
          if (item.done || item.position !== latest.position || item.setIndex <= latest.setIndex) continue;
          nextDraft[item.id] = weightDisplay;
        }
        return nextDraft;
      });
    }

    const persistTargets = cascadeValues
      ? nextSets.filter(
          (item) =>
            item.id === latest.id ||
            (!item.done && item.position === latest.position && item.setIndex > latest.setIndex),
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
    // Ticking before GO in a For Time session starts the clock straight away.
    if (done && forTime && !sessionClock.started) sessionClock.start();
    const ids = new Set(targets.map((set) => set.id));
    const current = setsRef.current;
    const marked = current.map((item) => (ids.has(item.id) ? { ...item, done } : item));
    const nextSets = done ? prefillOpenSetsFromCompleted(marked) : marked;
    const prefilled = done
      ? nextSets.filter((item, index) => {
          const prev = marked[index];
          return (
            prev != null &&
            !item.done &&
            (item.weight !== prev.weight ||
              item.reps !== prev.reps ||
              item.durationSec !== prev.durationSec ||
              item.distanceKm !== prev.distanceKm)
          );
        })
      : [];
    commitSets(nextSets);
    setUnlocked((unlockedIds) => {
      if (![...ids].some((id) => unlockedIds.has(id))) return unlockedIds;
      const next = new Set(unlockedIds);
      for (const id of ids) next.delete(id);
      return next;
    });
    if (prefilled.length > 0) {
      setWeightDraft((draft) => {
        const next = { ...draft };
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
        .map((set) => {
          const source = nextSets.find((item) => item.id === set.id) ?? set;
          return queueSetWrite(set.id, () =>
            updateSet(set.id, {
              done,
              weight: source.weight,
              reps: source.reps,
              durationSec: source.durationSec,
              distanceKm: source.distanceKm,
            }),
          );
        }),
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
    if (done && !forTime) {
      restLabelRef.current = label;
      setSetPrompt(true);
    }
  }

  async function toggleClusterExercise(cluster: ExerciseCluster, group: SessionSet[], done: boolean, label: string) {
    const targets = cluster.type === 'superset' ? setsInCluster(cluster) : group;
    await markSetsDone(targets, done);
    if (done && !forTime) {
      restLabelRef.current = label;
      setSetPrompt(true);
    }
  }

  function startIntervals(
    cluster: ExerciseCluster,
    group: SessionSet[],
    plan: { targetDurationSec?: number | null; targetRestSec?: number | null } | undefined,
    label: string,
  ) {
    const open = group.filter((set) => !set.done).sort((a, b) => a.setIndex - b.setIndex);
    const first = open[0];
    if (!first) return;
    const workSec =
      (first.durationSec != null && first.durationSec > 0 ? first.durationSec : null) ??
      (plan?.targetDurationSec != null && plan.targetDurationSec > 0 ? plan.targetDurationSec : null) ??
      (Number.parseInt(first.reps, 10) || 30);
    const restSec = plan?.targetRestSec != null && plan.targetRestSec >= 0 ? plan.targetRestSec : workSec;
    // Superset: one rep (on + off), then hand back so the partner exercise can be logged.
    const superset = cluster.type === 'superset';
    const targets = superset ? [first] : open;
    if (rest.active) rest.dismiss();
    setSetPrompt(false);
    primeIntervalAudio();
    const now = Date.now();
    setIntervalJob({
      id: `${first.id}-${now}`,
      run: startIntervalRun({ workSec, restSec, rounds: targets.length, skipFinalRest: !superset, now }),
      label,
      setIds: targets.map((set) => set.id),
      firstRep: group.findIndex((set) => set.id === first.id) + 1,
      totalReps: group.length,
      minimized: false,
    });
  }

  const markSetsDoneRef = useRef(markSetsDone);
  markSetsDoneRef.current = markSetsDone;
  const onIntervalWorkDone = useCallback((setId: string) => {
    const set = setsRef.current.find((item) => item.id === setId);
    if (set && !set.done) void markSetsDoneRef.current([set], true);
  }, []);
  const closeIntervals = useCallback(() => setIntervalJob(null), []);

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

  /** Replace a slot with a random similar exercise (the picker's "Surprise me"). */
  async function surpriseSwap(position: number) {
    const group = groups.find(([item]) => item === position)?.[1];
    const currentId = group?.[0]?.exerciseId;
    if (!group || !currentId || adding) return;
    setAdding(true);
    try {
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
      await swapSlotTo(position, group, result.exercise);
      setOffered((current) => ({ ...current, [position]: result.offeredIds }));
      setAddOpen(false);
      setAddQuery('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not swap exercise');
    } finally {
      setAdding(false);
    }
  }

  async function swapSlotTo(position: number, group: SessionSet[], exercise: { id: string; name: string }) {
    const currentId = group[0]?.exerciseId;
    if (!sessionId || !userId) return;
    const loaded = records[exercise.id] ? records : { ...records, ...(await loadRecords(userId, [exercise.id])) };
    if (loaded !== records) setRecords(loaded);
    const lastWeight = loaded[exercise.id]?.lastWeight ?? '';
    const lastReps = loaded[exercise.id]?.lastReps?.trim() ?? '';
    await replaceSessionExercise({
      sessionId,
      position,
      exerciseId: exercise.id,
      name: exercise.name,
      lastWeight,
    });
    const swapped = group.map((set) => ({
      ...set,
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      weight: lastWeight,
      reps: lastReps || set.reps,
      done: false,
    }));
    if (lastReps) {
      await Promise.all(swapped.map((set) => updateSet(set.id, { reps: set.reps, done: false })));
    }
    commitSets(
      setsRef.current.map((set) => {
        const hit = swapped.find((row) => row.id === set.id);
        return hit ?? set;
      }),
    );
    setDetailId((current) => (current === currentId ? exercise.id : current));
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
    const exercises: WorkoutExercise[] = normalizeSupersets(groups.flatMap(([position, group]) => {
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
          supersetId: group[0]?.supersetId ?? null,
        },
      ];
    }));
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
              supersetId: exercise.supersetId,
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
        format: workout.format,
        timeCapSec: workout.timeCapSec,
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
    setIntervalJob(null);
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
        const libraryDirty = sessionExercises.length > 0 && (templateEmpty || signatureChanged || remixDirty);
        if (libraryDirty) {
          const choice = finishLibraryChoice ?? 'sessionOnly';
          if (choice === 'update') {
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
          } else if (choice === 'saveAs') {
            const name =
              finishSaveAsName.trim() || `${workout.name.trim() || 'Workout'} (copy)`;
            linkedWorkoutId = await createWorkout({
              householdId: activeHousehold.id,
              userId,
              name,
              visibility: workout.visibility,
              splitId: workout.splitId,
              durationMin: workout.durationMin,
              format: workout.format,
              timeCapSec: workout.timeCapSec,
              level: workout.level,
              goal: workout.goal,
              equipment: workout.equipment,
              sourceWorkoutId: workout.id,
              personIds: workout.personIds,
              buddyUserIds: [],
              exercises: sessionExercises,
            });
            await linkSessionWorkout(sessionId, linkedWorkoutId, name);
          }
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
        timing: finishTiming(),
      });
      await invalidateTrainBurnQueries(queryClient, {
        householdId: activeHousehold.id,
        userId,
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

  const allDone = sets.length > 0 && sets.every((set) => set.done);
  const rounds = groups.reduce((max, [, group]) => Math.max(max, group.length), 0);
  const round = forTimeRound(
    groups.map(([, group]) => group.filter((set) => set.done).length),
    rounds,
  );

  function finishTiming() {
    const measured = sessionClock.elapsedNow();
    const typed = parseElapsed(finishTime);
    const activeSec = typed ?? measured;
    if (!forTime) return { activeSec, format, capped: false };
    const result = forTimeResult(activeSec, timeCapSec, allDone);
    // Unfinished For Time results never count as a best time.
    return { activeSec: result.sec, format, capped: result.capped || !allDone };
  }

  function libraryChangedOnFinish() {
    if (!workout?.id || !userId || workout.createdBy !== userId) return false;
    const templateEmpty = workout.exercises.length === 0;
    const signatureChanged = savedSignature !== exerciseSignature(sets);
    return templateEmpty || signatureChanged || remixDirty;
  }

  function openFinish() {
    if (!sessionId || finishing) return;
    if (changesOpen || finishSaveAsOpen || scoreOpen) return;
    resumeOnCloseRef.current = sessionClock.running;
    if (sessionClock.running) sessionClock.pause();
    const measured = sessionClock.elapsedNow();
    const shown = forTime ? forTimeResult(measured, timeCapSec, allDone).sec : measured;
    setFinishTime(formatElapsed(shown));
    if (libraryChangedOnFinish()) {
      setFinishLibraryChoice(null);
      setChangesOpen(true);
      return;
    }
    setFinishLibraryChoice(null);
    setScoreOpen(true);
  }

  function closeFinish() {
    setScoreOpen(false);
    setChangesOpen(false);
    setFinishSaveAsOpen(false);
    if (resumeOnCloseRef.current) sessionClock.resume();
    resumeOnCloseRef.current = false;
  }

  function pickFinishLibrary(choice: 'update' | 'saveAs' | 'sessionOnly') {
    setFinishLibraryChoice(choice);
    setChangesOpen(false);
    if (choice === 'saveAs') {
      setFinishSaveAsName(`${workout?.name?.trim() || 'Workout'} (copy)`);
      setFinishSaveAsOpen(true);
      return;
    }
    setScoreOpen(true);
  }

  function confirmFinishSaveAs() {
    if (!finishSaveAsName.trim()) return;
    setFinishSaveAsOpen(false);
    setScoreOpen(true);
  }

  async function askFinish() {
    openFinish();
  }

  // For Time: stop the clock when every round is ticked or the cap is hit.
  const openFinishRef = useRef(openFinish);
  openFinishRef.current = openFinish;
  useEffect(() => {
    if (!forTime || !sessionClock.running || scoreOpen || changesOpen || finishSaveAsOpen || finishing) return;
    const capHit = timeCapSec != null && sessionClock.elapsedSec >= timeCapSec;
    if (allDone || capHit) {
      openFinishRef.current();
      resumeOnCloseRef.current = !allDone && !capHit;
    }
  }, [
    forTime,
    allDone,
    timeCapSec,
    sessionClock.running,
    sessionClock.elapsedSec,
    scoreOpen,
    changesOpen,
    finishSaveAsOpen,
    finishing,
  ]);

  useEffect(() => {
    if (!forTime || !userId || !workout?.id) {
      setBestSec(null);
      return;
    }
    let cancelled = false;
    void loadBestForTime(userId, workout.id)
      .then((value) => {
        if (!cancelled) setBestSec(value);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [forTime, userId, workout?.id]);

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
        {sessionId ? (
          <SessionClockBar
            state={sessionClock}
            format={format}
            timeCapSec={timeCapSec}
            round={round}
            rounds={rounds}
            bestSec={bestSec}
          />
        ) : null}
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
        {clusters.map((cluster, clusterIndex) => {
          const cards = cluster.indices.map((slot) => {
            const entry = groups[slot];
            if (!entry) return null;
            const [position, group] = entry;
            const name = group[0]?.exerciseName ?? 'Exercise';
            const canUp = movedOrder(position, -1) !== null;
            const canDown = movedOrder(position, 1) !== null;
            const menuOpen = menuPosition === position;
            const openUnit = () => {
              setMenuPosition(null);
              setUnitScope('workout');
              setUnitPick({
                position,
                exerciseId: group[0]?.exerciseId ?? null,
                name,
                unit: resolveSessionUnit(savedPlan(position, group[0]?.exerciseId), group),
              });
            };
            const menuActions = [
              {
                key: 'up',
                label: 'Up',
                disabled: !canUp,
                onPress: () => {
                  setMenuPosition(null);
                  void moveExercise(position, -1);
                },
              },
              {
                key: 'down',
                label: 'Down',
                disabled: !canDown,
                onPress: () => {
                  setMenuPosition(null);
                  void moveExercise(position, 1);
                },
              },
              { key: 'unit', label: 'Unit', disabled: false, onPress: openUnit },
              {
                key: 'swap',
                label: 'Swap',
                disabled: false,
                onPress: () => {
                  setMenuPosition(null);
                  void openAddExercise({ kind: 'swap', position });
                },
              },
              cluster.type === 'superset'
                ? {
                    key: 'unlink',
                    label: 'Unlink',
                    disabled: false,
                    onPress: () => {
                      setMenuPosition(null);
                      void unlinkFromSuperset(position);
                    },
                  }
                : {
                    key: 'superset',
                    label: 'Superset',
                    disabled: false,
                    onPress: () => {
                      setMenuPosition(null);
                      void openAddExercise({ kind: 'superset', position });
                    },
                  },
            ];
            const exerciseTools = (
              <View style={styles.exerciseTools}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`More for ${exerciseTitle(name)}`}
                  accessibilityState={{ expanded: menuOpen }}
                  onPress={() => setMenuPosition((current) => (current === position ? null : position))}
                  hitSlop={6}
                  style={({ pressed }) => [styles.toolBtn, styles.toolBtnInfo, pressed && styles.toolBtnPressed]}>
                  <Text style={styles.toolGlyph}>⋯</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${exerciseTitle(name)}`}
                  onPress={() => {
                    setMenuPosition(null);
                    void askRemoveExercise(position, name);
                  }}
                  hitSlop={6}
                  style={({ pressed }) => [styles.toolBtn, styles.toolBtnRemove, pressed && styles.toolBtnPressed]}>
                  <Text style={[styles.toolGlyph, styles.toolGlyphRemove]}>×</Text>
                </Pressable>
              </View>
            );
            const exerciseMenu = menuOpen ? (
              <View style={styles.exerciseMenu}>
                {menuActions.map((action) => (
                  <Pressable
                    key={action.key}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: action.disabled }}
                    disabled={action.disabled}
                    onPress={action.onPress}
                    style={({ pressed }) => [
                      styles.menuChip,
                      action.disabled && styles.actionDisabled,
                      pressed && !action.disabled && styles.toolBtnPressed,
                    ]}>
                    <Text style={styles.menuChipLabel}>{action.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null;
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
              targetRestSec:
                unit === 'sec'
                  ? (plan?.targetRestSec ?? group[0]?.durationSec ?? plan?.targetDurationSec ?? null)
                  : null,
              targetDistanceKm: plan?.targetDistanceKm ?? group[0]?.distanceKm ?? null,
            });
            const part = cluster.type === 'superset' ? `Part ${cluster.indices.indexOf(slot) + 1}` : '';
            const intervalButton =
              unit === 'sec' && doneCount < group.length ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Start interval timer for ${exerciseTitle(name)}`}
                  disabled={intervalJob != null}
                  onPress={() => startIntervals(cluster, group, plan, exerciseTitle(name))}
                  style={({ pressed }) => [
                    styles.intervalStart,
                    intervalJob != null && styles.actionDisabled,
                    pressed && styles.intervalStartPressed,
                  ]}>
                  <Text style={styles.intervalStartLabel}>
                    ▶ {cluster.type === 'superset' ? 'Start rep' : doneCount > 0 ? 'Resume intervals' : 'Start intervals'}
                  </Text>
                </Pressable>
              ) : null;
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
                    <View style={styles.exerciseHead}>
                      <View style={styles.exerciseCopy}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            if (exerciseId) setDetailId(exerciseId);
                          }}>
                          <Text style={styles.compactName} numberOfLines={2}>
                            {exerciseTitle(name)}
                          </Text>
                        </Pressable>
                        <Pressable accessibilityRole="button" onPress={openUnit} hitSlop={4}>
                          <Text style={styles.compactMeta}>{trackingLabel}</Text>
                        </Pressable>
                      </View>
                      {exerciseTools}
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: exerciseDone }}
                        accessibilityLabel={
                          exerciseDone ? `${exerciseTitle(name)} done` : `Check off ${exerciseTitle(name)}`
                        }
                        onPress={() => {
                          void toggleClusterExercise(cluster, group, !exerciseDone, exerciseTitle(name));
                        }}
                        hitSlop={8}
                        style={[styles.setCheck, exerciseDone && styles.setCheckOn]}>
                        <Text style={[styles.setCheckMark, exerciseDone && styles.setCheckMarkOn]}>
                          {exerciseDone ? '✓' : ''}
                        </Text>
                      </Pressable>
                    </View>
                    {exerciseMenu}
                    {userId && workout?.id ? (
                      <NoteLine
                        label="Mine"
                        value={workout.notes.find((item) => item.position === position)?.body ?? ''}
                        editable
                        maxLength={280}
                        onSave={(body) => void savePersonalNote(position, body)}
                      />
                    ) : null}
                    {intervalButton}
                  </View>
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
                  <View style={styles.exerciseCopy}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        if (exerciseId) setDetailId(exerciseId);
                      }}>
                      <Text style={styles.exerciseName}>{exerciseTitle(name)}</Text>
                    </Pressable>
                    <View style={styles.exerciseMetaRow}>
                      {plan?.targetEffort ? <EffortBadge effort={plan.targetEffort} /> : null}
                      {metaBits.length > 0 ? (
                        <Pressable accessibilityRole="button" onPress={openUnit} hitSlop={4}>
                          <Text style={styles.exerciseMeta}>{metaBits.join(' · ')}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                  {progress?.isPr ? <Badge label="PR" /> : null}
                  {exerciseTools}
                </View>
                {exerciseMenu}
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
                {intervalButton}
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
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Add an exercise to this superset"
                disabled={!sessionId || adding}
                onPress={() => {
                  const last = groups[cluster.indices[cluster.indices.length - 1] ?? -1]?.[0];
                  if (last != null) void openAddExercise({ kind: 'superset', position: last });
                }}
                hitSlop={8}
                style={styles.supersetAdd}>
                <Text style={styles.swap}>+ Add to superset</Text>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
      {intervalJob ? (
        <IntervalTimer
          key={intervalJob.id}
          job={intervalJob}
          onChange={setIntervalJob}
          onWorkDone={onIntervalWorkDone}
          onFinish={closeIntervals}
          onStop={closeIntervals}
        />
      ) : null}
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
      <Sheet
        visible={unitPick != null}
        title={unitPick ? exerciseTitle(unitPick.name) : 'Unit'}
        onClose={() => {
          if (unitBusy) return;
          setUnitPick(null);
          setUnitScope('workout');
        }}>
        {unitPick ? (
          <View style={styles.unitSheet}>
            <View style={styles.unitRow}>
              {TARGET_UNITS.map((unit) => (
                <Pressable
                  key={unit}
                  accessibilityRole="button"
                  accessibilityState={{ selected: unit === unitPick.unit }}
                  disabled={unitBusy}
                  onPress={() => void applySessionUnit(unit)}
                  style={({ pressed }) => [
                    styles.unitChip,
                    unit === unitPick.unit && styles.unitChipActive,
                    pressed && styles.unitChipPressed,
                  ]}>
                  <Text style={[styles.unitChipLabel, unit === unitPick.unit && styles.unitChipLabelActive]}>
                    {targetUnitLabel(unit)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.unitRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: unitScope === 'workout' }}
                disabled={unitBusy}
                onPress={() => setUnitScope('workout')}
                style={({ pressed }) => [
                  styles.unitChip,
                  unitScope === 'workout' && styles.unitChipActive,
                  pressed && styles.unitChipPressed,
                ]}>
                <Text style={[styles.unitChipLabel, unitScope === 'workout' && styles.unitChipLabelActive]}>
                  Workout
                </Text>
              </Pressable>
              {unitPick.exerciseId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: unitScope === 'library' }}
                  disabled={unitBusy}
                  onPress={() => setUnitScope('library')}
                  style={({ pressed }) => [
                    styles.unitChip,
                    unitScope === 'library' && styles.unitChipActive,
                    pressed && styles.unitChipPressed,
                  ]}>
                  <Text style={[styles.unitChipLabel, unitScope === 'library' && styles.unitChipLabelActive]}>
                    Library
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </Sheet>
      <Sheet visible={addOpen} title={pickTitle} onClose={() => setAddOpen(false)}>
        <View style={styles.addSheet}>
          {pickMode.kind === 'superset' ? (
            <Text style={styles.addHint}>Pick an exercise to do back-to-back with {pickAnchorName}.</Text>
          ) : null}
          <Field value={addQuery} onChangeText={setAddQuery} placeholder="Search exercises" editable={!adding} />
          <FilterBar>
            <FilterDropdown
              id="muscle"
              label="Muscle"
              value={addMuscle}
              valueLabel={addMuscle || 'All'}
              open={addFilterMenu === 'muscle'}
              options={[{ value: '' as const, label: 'All' }, ...REMIX_CATEGORIES.map((item) => ({ value: item, label: item }))]}
              active={addMuscle !== ''}
              onToggle={toggleAddFilter}
              onSelect={pickAddFilter(setAddMuscle)}
            />
            {userId ? (
              <FilterDropdown
                id="show"
                label="Show"
                value={addShow}
                valueLabel={
                  addShow === 'favourites'
                    ? `Favourites (${favouriteIds.size})`
                    : addShow === 'hidden'
                      ? `Hidden (${hiddenIds.size})`
                      : 'All'
                }
                open={addFilterMenu === 'show'}
                options={[
                  { value: 'all' as const, label: 'All' },
                  { value: 'favourites' as const, label: 'Favourites' },
                  { value: 'hidden' as const, label: 'Hidden' },
                ]}
                active={addShow !== 'all'}
                onToggle={toggleAddFilter}
                onSelect={pickAddFilter(setAddShow)}
              />
            ) : null}
          </FilterBar>
          <ScrollView style={styles.addList} keyboardShouldPersistTaps="handled">
            {pickMode.kind === 'swap' && swapCategory ? (
              <Pressable
                accessibilityRole="button"
                disabled={adding}
                onPress={() => void surpriseSwap(pickMode.position)}
                style={styles.addRow}>
                <Text style={[styles.addName, styles.addAccent]}>Surprise me</Text>
                <Text style={styles.addMeta}>Random similar exercise</Text>
              </Pressable>
            ) : null}
            {pickMode.kind === 'superset' && pickNextName ? (
              <Pressable
                accessibilityRole="button"
                disabled={adding}
                onPress={() => void pairWithNext(pickMode.position)}
                style={styles.addRow}>
                <Text style={[styles.addName, styles.addAccent]} numberOfLines={1}>
                  Pair with {pickNextName}
                </Text>
                <Text style={styles.addMeta}>Already in this workout, next in line</Text>
              </Pressable>
            ) : null}
            {addResults.map((exercise) => (
              <View key={exercise.id} style={styles.addRowWrap}>
                <Pressable
                  accessibilityRole="button"
                  disabled={adding}
                  onPress={() => void pickExercise(exercise)}
                  style={styles.addRow}>
                  <Text style={styles.addName} numberOfLines={1}>
                    {favouriteIds.has(exercise.id) ? '★ ' : ''}
                    {exerciseTitle(exercise.name)}
                  </Text>
                  <Text style={styles.addMeta} numberOfLines={1}>
                    {[exercise.bodyPart, exercise.equipment].filter(Boolean).join(' · ')}
                  </Text>
                </Pressable>
                {userId ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      favouriteIds.has(exercise.id) ? 'Remove favourite' : 'Add favourite'
                    }
                    disabled={adding}
                    hitSlop={8}
                    onPress={() => void toggleFavouriteExercise(exercise.id)}
                    style={styles.addFav}>
                    <Text style={styles.addFavLabel}>{favouriteIds.has(exercise.id) ? '★' : '☆'}</Text>
                  </Pressable>
                ) : null}
              </View>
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
      <Sheet visible={changesOpen} title="You changed this workout" onClose={closeFinish}>
        <View style={styles.changesBlock}>
          {workout?.name ? <Text style={styles.finishLabel}>{workout.name}</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Update workout"
            onPress={() => pickFinishLibrary('update')}
            style={styles.modeButton}>
            <Text style={styles.modeLabel}>Update workout</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Save as new"
            onPress={() => pickFinishLibrary('saveAs')}
            style={styles.modeButton}>
            <Text style={styles.modeLabel}>Save as new</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Keep original"
            onPress={() => pickFinishLibrary('sessionOnly')}
            style={styles.modeButton}>
            <Text style={styles.modeLabel}>Keep original</Text>
          </Pressable>
        </View>
      </Sheet>
      <Sheet visible={finishSaveAsOpen} title="Save as new" onClose={closeFinish}>
        <View style={styles.saveForm}>
          <Field
            value={finishSaveAsName}
            onChangeText={setFinishSaveAsName}
            placeholder="Workout name"
            editable={!finishing}
          />
          <TrainButton
            label="Continue"
            fill
            disabled={finishSaveAsName.trim().length === 0}
            onPress={confirmFinishSaveAs}
          />
        </View>
      </Sheet>
      <Sheet visible={scoreOpen} title="Finish" onClose={closeFinish}>
        <View style={styles.scoreBlock}>
          <Text style={styles.finishLabel}>{forTime ? 'Your time' : 'Workout time'}</Text>
          <Field value={finishTime} onChangeText={setFinishTime} placeholder="mm:ss" editable={!finishing} />
          {finishTime.trim() && parseElapsed(finishTime) == null ? (
            <Text style={styles.saveError}>Use mm:ss, h:mm:ss or minutes</Text>
          ) : null}
          {forTime && finishTiming().capped ? (
            <Text style={styles.finishNote}>Time cap reached. Saved as capped.</Text>
          ) : forTime && bestSec != null ? (
            <Text style={styles.finishNote}>
              {(parseElapsed(finishTime) ?? Infinity) < bestSec
                ? `New best! Previous ${formatElapsed(bestSec)}`
                : `Best ${formatElapsed(bestSec)}`}
            </Text>
          ) : null}
          {workout?.id ? <Text style={styles.finishLabel}>Rate it to finish</Text> : null}
          <View style={[styles.scores, !workout?.id && styles.hidden]}>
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
          <TrainButton
            label={workout?.id ? 'Finish without rating' : 'Finish'}
            tone={workout?.id ? 'ghost' : 'accent'}
            disabled={finishing || (finishTime.trim() !== '' && parseElapsed(finishTime) == null)}
            onPress={() => void complete(null)}
          />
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
  unitSheet: { gap: 12, paddingBottom: 8 },
  unitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  unitChip: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgCard,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  unitChipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  unitChipPressed: { opacity: 0.85 },
  unitChipLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '700' },
  unitChipLabelActive: { color: colors.accent },
  addList: { maxHeight: 340 },
  addRowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  addRow: {
    flex: 1,
    gap: 2,
    paddingVertical: 10,
  },
  addFav: { paddingVertical: 10, paddingHorizontal: 4 },
  addFavLabel: { color: colors.accent, fontSize: 18, fontWeight: '700' },
  addName: { color: colors.text, fontSize: 15, fontWeight: '600' },
  addMeta: { color: colors.textMuted, fontSize: 12 },
  addAccent: { color: colors.accent },
  addHint: { color: colors.textMuted, fontSize: 13 },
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
  supersetAdd: { alignSelf: 'flex-start', paddingHorizontal: 4, paddingVertical: 4 },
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
  compactName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  compactMeta: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  exercise: {
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  exerciseHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  exerciseCopy: { flex: 1, minWidth: 0, gap: 2 },
  exerciseName: { color: colors.text, fontSize: 15, fontWeight: '700' },
  exerciseMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  exerciseMeta: { color: colors.textMuted, fontSize: 12 },
  exerciseTools: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2 },
  toolBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolBtnInfo: { backgroundColor: colors.accentSoft, borderColor: colors.accentMuted },
  toolBtnRemove: { backgroundColor: colors.dangerBg, borderColor: colors.danger },
  toolBtnPressed: { opacity: 0.85 },
  toolGlyph: { color: colors.accent, fontSize: 18, fontWeight: '800', lineHeight: 20 },
  toolGlyphRemove: { color: colors.danger },
  exerciseMenu: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  menuChip: {
    flexGrow: 1,
    flexBasis: '30%',
    minHeight: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  menuChipLabel: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  swap: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  remove: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  actionDisabled: { opacity: 0.35 },
  setActions: { flexDirection: 'row', gap: 16, marginTop: 8 },
  intervalStart: {
    marginTop: 8,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: '#15803D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  intervalStartPressed: { opacity: 0.85 },
  intervalStartLabel: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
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
  changesBlock: { gap: 10, paddingBottom: 8 },
  finishLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  finishNote: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  hidden: { display: 'none' },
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
