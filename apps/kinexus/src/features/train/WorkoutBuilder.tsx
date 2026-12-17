import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  FlatList,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  canPublishTrainGlobal,
  clusterExercises,
  defaultTrackingTargets,
  exerciseGuideKind,
  filterExerciseLibraryPrefs,
  formatTrackingTarget,
  guideOptionsFor,
  guideTitleFor,
  inferTracking,
  linkSuperset,
  normalizeSupersets,
  normalizeTrainShare,
  REMIX_CATEGORIES,
  REMIX_CATEGORY_COLOR,
  exerciseMatchesRemixCategory,
  exerciseSearchScore,
  estimateWorkout,
  getRemixDefaultsForCategory,
  remixCategoryOf,
  sortFavouritesFirst,
  TARGET_UNITS,
  targetUnitFrom,
  targetUnitLabel,
  trackingCompatTargets,
  trackingTypeFrom,
  unitToTracking,
  TRAIN_GLOBAL_EQUIPMENT,
  TRAIN_GLOBAL_GOALS,
  TRAIN_GLOBAL_LEVELS,
  trainGlobalEquipmentLabel,
  trainGlobalGoalLabel,
  trainGlobalLevelLabel,
  trainVisibilityOptions,
  unlinkSuperset,
  type EffortLevel,
  type ExerciseLibraryShow,
  type RemixCategory,
  type TargetUnit,
  type TrainGlobalEquipment,
  type TrainGlobalGoal,
  type TrainGlobalLevel,
  type TrainVisibility,
  type WorkoutFormat,
} from '@kinexus/domain';

import { OptionTiles } from '@/src/features/household/option-tiles';
import { AppModal } from '@/src/features/shell/AppModal';
import { FilterBar, FilterDropdown, useFilterMenus } from '@/src/features/shell/FilterMenu';
import { ErrorBanner, LoadingState } from '@/src/features/shell/states';
import { colors, radius, space } from '@/src/features/shell/theme';
import { useExperienceMode } from '@/src/lib/experience-mode';
import { useCreator } from '@/src/features/creators/use-creator';
import { useStaffAccess } from '@/src/features/staff/use-staff';
import {
  favouriteExercise,
  hideExercise,
  loadExerciseTrackingPrefs,
  loadFavouriteExerciseIds,
  loadHiddenExerciseIds,
  loadLibrary,
  unfavouriteExercise,
  unhideExercise,
  upsertExerciseTrackingPref,
  type LibraryExercise,
  type WorkoutDraft,
} from '@/src/features/train/api';
import { CustomExerciseForm } from '@/src/features/train/CustomExerciseForm';
import {
  loadExerciseGroups,
  type ExerciseGroup,
} from '@/src/features/train/custom-exercises-api';
import { exerciseFacts, exerciseTitle, prettyLabel } from '@/src/features/train/format';
import { normaliseRepsTarget } from '@/src/features/train/normalise-reps-target';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';
import {
  ExerciseSteps,
  Field,
  MediaGallery,
  NoteLine,
  Pill,
  SearchField,
  Segmented,
  TextAction,
  TrainButton,
  TrainPage,
  VisibilityPicker,
} from '@/src/features/train/ui';

export type WorkoutBuilderSeed = {
  name: string;
  visibility: WorkoutDraft['visibility'];
  personIds: string[];
  buddyUserIds?: string[];
  level?: TrainGlobalLevel | null;
  goal?: TrainGlobalGoal | null;
  equipment?: TrainGlobalEquipment[];
  splitId: string | null;
  durationMin: number | null;
  /** standard (default) or for_time (race the list against the clock). */
  format?: WorkoutFormat;
  /** For Time cap in seconds. */
  timeCapSec?: number | null;
  exercises: {
    exerciseId: string | null;
    name: string;
    tracking?: ReturnType<typeof trackingTypeFrom>;
    targetUnit?: TargetUnit;
    targetSets: number;
    targetReps: string;
    targetDurationSec?: number | null;
    /** Intervals: seconds off after each active period. */
    targetRestSec?: number | null;
    targetDistanceKm?: number | null;
    /** Stored kg. */
    targetWeight?: number | null;
    targetEffort?: EffortLevel | null;
    targetRpe?: number | null;
    note?: string;
    supersetId?: string | null;
  }[];
  notes?: { position: number; body: string }[];
};

export type WorkoutBuilderResult = WorkoutBuilderSeed & { start: boolean };

export const EMPTY_WORKOUT_SEED: WorkoutBuilderSeed = {
  name: '',
  visibility: 'private',
  personIds: [],
  buddyUserIds: [],
  level: null,
  goal: null,
  equipment: [],
  splitId: null,
  durationMin: null,
  exercises: [],
};

type BuiltExercise = {
  key: string;
  exerciseId: string | null;
  name: string;
  category: RemixCategory | null;
  targetUnit: TargetUnit;
  /** Raw sets text while editing; parsed on blur/save. */
  targetSets: string;
  /** Amount in the exercise unit (reps range, sec, min, km, or m). */
  targetReps: string;
  /** Optional km when unit is min (walk 60 min · 5 km). */
  distanceRaw: string;
  /** Rest seconds between active periods when unit is sec. */
  restRaw: string;
  /** Stored kg. */
  targetWeight: number | null;
  targetEffort: EffortLevel | null;
  targetRpe: number | null;
  note: string;
  personalNote: string;
  supersetId: string | null;
};

function parseSets(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(value) || value < 1 || value > 20) return null;
  return value;
}

function repsValid(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed !== '0';
}

function amountRawFromSeed(
  exercise: WorkoutBuilderSeed['exercises'][number],
  unit: TargetUnit,
): string {
  if (unit === 'min') {
    if (exercise.targetDurationSec != null && exercise.targetDurationSec > 0) {
      return String(Math.max(1, Math.round(exercise.targetDurationSec / 60)));
    }
    const minutes = Number.parseInt(exercise.targetReps, 10);
    return Number.isFinite(minutes) && minutes > 0 ? String(minutes) : '30';
  }
  if (unit === 'sec') {
    if (exercise.targetDurationSec != null && exercise.targetDurationSec > 0) {
      return String(exercise.targetDurationSec);
    }
    const seconds = Number.parseInt(exercise.targetReps, 10);
    return Number.isFinite(seconds) && seconds > 0 ? String(seconds) : '30';
  }
  if (unit === 'km') {
    if (exercise.targetDistanceKm != null && exercise.targetDistanceKm > 0) {
      return String(exercise.targetDistanceKm);
    }
    const km = Number.parseFloat(exercise.targetReps);
    return Number.isFinite(km) && km > 0 ? String(km) : '2';
  }
  if (unit === 'm') {
    if (exercise.targetDistanceKm != null && exercise.targetDistanceKm > 0) {
      return String(Math.max(1, Math.round(exercise.targetDistanceKm * 1000)));
    }
    const metres = Number.parseInt(exercise.targetReps, 10);
    return Number.isFinite(metres) && metres > 0 ? String(metres) : '200';
  }
  return exercise.targetReps;
}

function amountValid(unit: TargetUnit, raw: string): boolean {
  const trimmed = raw.trim();
  if (unit === 'reps') return repsValid(trimmed);
  const value = unit === 'km' ? Number.parseFloat(trimmed) : Number.parseInt(trimmed, 10);
  if (!Number.isFinite(value)) return false;
  if (unit === 'sec') return value >= 5 && value <= 3600;
  if (unit === 'min') return value >= 1 && value <= 1440;
  if (unit === 'km') return value >= 0.01 && value <= 999;
  if (unit === 'm') return value >= 1 && value <= 99999;
  return false;
}

function restValid(raw: string): boolean {
  const value = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(value) && value >= 0 && value <= 3600;
}

function restRawFromSeed(exercise: WorkoutBuilderSeed['exercises'][number], unit: TargetUnit): string {
  if (unit !== 'sec') return '';
  if (exercise.targetRestSec != null && exercise.targetRestSec >= 0) return String(exercise.targetRestSec);
  return amountRawFromSeed(exercise, unit);
}

function fadeSets(unit: TargetUnit, setsRaw: string): boolean {
  return (unit === 'min' || unit === 'km' || unit === 'm') && (parseSets(setsRaw) ?? 1) === 1;
}

function targetText(exercise: BuiltExercise): string {
  const unit = exercise.targetUnit;
  const amount = Number.parseFloat(exercise.targetReps);
  const kmRaw = exercise.distanceRaw.trim();
  const optionalKm = kmRaw ? Number.parseFloat(kmRaw) : null;
  return formatTrackingTarget({
    tracking: unitToTracking(unit),
    targetUnit: unit,
    targetSets: parseSets(exercise.targetSets) ?? 1,
    targetReps: exercise.targetReps,
    targetDurationSec:
      unit === 'min'
        ? (Number.parseInt(exercise.targetReps, 10) || 30) * 60
        : unit === 'sec'
          ? Number.parseInt(exercise.targetReps, 10) || 30
          : null,
    targetRestSec: unit === 'sec' && restValid(exercise.restRaw) ? Number.parseInt(exercise.restRaw, 10) : null,
    targetDistanceKm:
      unit === 'km'
        ? Number.isFinite(amount)
          ? amount
          : 2
        : unit === 'm'
          ? (Number.parseInt(exercise.targetReps, 10) || 200) / 1000
          : optionalKm != null && Number.isFinite(optionalKm)
            ? optionalKm
            : null,
  });
}

type CatalogRow = {
  exercise: LibraryExercise;
  category: RemixCategory | null;
  haystack: string;
};

let cachedLibrary: LibraryExercise[] | null = null;
let libraryRequest: Promise<LibraryExercise[]> | null = null;

function ensureLibrary(force = false): Promise<LibraryExercise[]> {
  if (!force && cachedLibrary) return Promise.resolve(cachedLibrary);
  if (!force && libraryRequest) return libraryRequest;
  libraryRequest = loadLibrary()
    .then((rows) => {
      cachedLibrary = rows;
      return rows;
    })
    .finally(() => {
      libraryRequest = null;
    });
  return libraryRequest;
}

function toSelected(seed: WorkoutBuilderSeed): BuiltExercise[] {
  return seed.exercises.map((exercise, index) => {
    const tracking = trackingTypeFrom(exercise.tracking);
    const targetUnit = targetUnitFrom(exercise.targetUnit, tracking, {
      targetDistanceKm: exercise.targetDistanceKm,
    });
    return {
      key: exercise.exerciseId ?? `saved-${index}`,
      exerciseId: exercise.exerciseId,
      name: exercise.name,
      category: null,
      targetUnit,
      targetSets: String(exercise.targetSets),
      targetReps: amountRawFromSeed(exercise, targetUnit),
      restRaw: restRawFromSeed(exercise, targetUnit),
      distanceRaw:
        targetUnit === 'min' && exercise.targetDistanceKm != null && exercise.targetDistanceKm > 0
          ? String(exercise.targetDistanceKm)
          : '',
      targetWeight: exercise.targetWeight ?? null,
      targetEffort: exercise.targetEffort ?? null,
      targetRpe: exercise.targetRpe ?? null,
      note: exercise.note ?? '',
      personalNote: seed.notes?.find((note) => note.position === index)?.body ?? '',
      supersetId: exercise.supersetId ?? null,
    };
  });
}

function nextSupersetId(): string {
  return `ss-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function WorkoutBuilder({
  presentation,
  seed,
  people,
  buddies = [],
  editable,
  onClose,
  closeLabel,
  onEdit,
  onDelete,
  onShare,
  onCopy,
  onSubmit,
  onPersonalNotes,
  saveOnly = false,
}: {
  presentation: 'modal' | 'page';
  seed: WorkoutBuilderSeed;
  people: { id: string; name: string }[];
  buddies?: { id: string; name: string }[];
  editable: boolean;
  onClose?: () => void;
  /** Page mode: name of the page Back returns to. */
  closeLabel?: string;
  /** Read-only viewer → open editor (Generate preview drafts). */
  onEdit?: () => void;
  onDelete?: () => void | Promise<void>;
  onShare?: () => void;
  onCopy?: () => void | Promise<void>;
  onSubmit: (result: WorkoutBuilderResult) => Promise<void>;
  onPersonalNotes?: (notes: { position: number; body: string }[]) => Promise<void>;
  /** Draft editing (Generate review): Save only, no Start. */
  saveOnly?: boolean;
}) {
  const creator = useCreator();
  const { user } = useAuth();
  const { activeHousehold, canManageHousehold, role } = useHousehold();
  const staff = useStaffAccess();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const narrow = width < 420;
  const userId = user && !user.isDevBypass ? user.id : null;
  const [customOpen, setCustomOpen] = useState(false);
  const [groups, setGroups] = useState<ExerciseGroup[]>([]);
  const visibilityOptions = useMemo(
    () =>
      trainVisibilityOptions({
        isApprovedCreator: creator.isApprovedCreator,
        current: seed.visibility as TrainVisibility,
      }),
    [creator.isApprovedCreator, seed.visibility],
  );
  const [meta] = useState({ splitId: seed.splitId, durationMin: seed.durationMin });
  const [format, setFormat] = useState<WorkoutFormat>(seed.format ?? 'standard');
  const [roundsRaw, setRoundsRaw] = useState(() =>
    String(Math.max(1, ...seed.exercises.map((exercise) => exercise.targetSets || 1))),
  );
  const [capRaw, setCapRaw] = useState(() => (seed.timeCapSec ? String(Math.round(seed.timeCapSec / 60)) : ''));
  const [name, setName] = useState(seed.name);
  const [visibility, setVisibility] = useState(seed.visibility);
  const [personIds, setPersonIds] = useState(seed.personIds);
  const [buddyUserIds, setBuddyUserIds] = useState(seed.buddyUserIds ?? []);
  const [level, setLevel] = useState<TrainGlobalLevel | null>(seed.level ?? null);
  const [goal, setGoal] = useState<TrainGlobalGoal | null>(seed.goal ?? null);
  const [equipment, setEquipment] = useState<TrainGlobalEquipment[]>(seed.equipment ?? []);

  useEffect(() => {
    if (visibility === 'global' && !creator.isApprovedCreator) {
      setVisibility('private');
    }
  }, [creator.isApprovedCreator, visibility]);
  const [selected, setSelected] = useState<BuiltExercise[]>(() => toSelected(seed));
  const [workoutNote, setWorkoutNote] = useState(() => seed.notes?.find((note) => note.position === -1)?.body ?? '');
  const [library, setLibrary] = useState<LibraryExercise[]>(cachedLibrary ?? []);
  const [libraryReady, setLibraryReady] = useState(cachedLibrary !== null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<RemixCategory | ''>('');
  const [libraryShow, setLibraryShow] = useState<'all' | 'favourites' | 'workout' | 'hidden'>('all');
  const [favouriteIds, setFavouriteIds] = useState<Set<string>>(new Set());
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [trackingPrefs, setTrackingPrefs] = useState<Map<string, TargetUnit>>(() => new Map());
  const [preview, setPreview] = useState<LibraryExercise | null>(null);
  const [returnToWorkout, setReturnToWorkout] = useState(false);
  const [pairFrom, setPairFrom] = useState<string | null>(null);
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'details' | 'workout' | 'library'>('workout');
  const [detailsOpen, setDetailsOpen] = useState(() => !seed.name.trim());
  const nameRef = useRef<TextInput>(null);
  const rowNodes = useRef<Record<string, View | null>>({});
  const { openMenu, toggleMenu, pick } = useFilterMenus();
  const split = useExperienceMode().mode === 'desktop';

  useEffect(() => {
    if (cachedLibrary) return;
    let cancelled = false;
    ensureLibrary()
      .then((rows) => {
        if (cancelled) return;
        setLibrary(rows);
        setLibraryReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Could not load exercises');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    void loadExerciseGroups(userId)
      .then(setGroups)
      .catch(() => setGroups([]));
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

  const catalog = useMemo<CatalogRow[]>(
    () =>
      library
        .filter((exercise) => exercise.status === 'active' && !exercise.mergedInto)
        .map((exercise) => ({
          exercise,
          category: remixCategoryOf(exercise),
          haystack: `${exercise.name} ${exercise.aliases.join(' ')} ${exercise.equipment} ${exercise.targetMuscle} ${exercise.bodyPart}`.toLowerCase(),
        })),
    [library],
  );

  useEffect(() => {
    if (catalog.length === 0) return;
    const byId = new Map(catalog.map((row) => [row.exercise.id, row.category]));
    setSelected((rows) => {
      let changed = false;
      const next = rows.map((row) => {
        if (row.category || !row.exerciseId) return row;
        const nextCategory = byId.get(row.exerciseId) ?? null;
        if (!nextCategory) return row;
        changed = true;
        return { ...row, category: nextCategory };
      });
      return changed ? next : rows;
    });
  }, [catalog]);

  const selectedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const exercise of selected) {
      if (exercise.exerciseId) ids.add(exercise.exerciseId);
    }
    return ids;
  }, [selected]);

  const matches = useMemo(() => {
    const ranked: { row: CatalogRow; score: number }[] = [];
    const prefShow: ExerciseLibraryShow =
      libraryShow === 'favourites' ? 'favourites' : libraryShow === 'hidden' ? 'hidden' : 'all';
    const prefFiltered =
      libraryShow === 'workout'
        ? catalog
        : filterExerciseLibraryPrefs(
            catalog.map((row) => row.exercise),
            { hiddenIds, favouriteIds, show: prefShow },
          );
    const allowed = libraryShow === 'workout' ? null : new Set(prefFiltered.map((exercise) => exercise.id));

    for (const row of catalog) {
      const taken = selectedIds.has(row.exercise.id);
      if (libraryShow === 'workout') {
        if (!taken) continue;
      } else {
        if (allowed && !allowed.has(row.exercise.id)) continue;
        if (split && taken) continue;
      }
      if (category && !exerciseMatchesRemixCategory(row.exercise, category)) continue;
      const score = exerciseSearchScore(query, row.haystack);
      if (score === null) continue;
      ranked.push({ row, score });
    }
    ranked.sort((a, b) => a.score - b.score);
    const ordered = ranked.map((item) => item.row);
    if (libraryShow !== 'all') return ordered;
    const favourited = sortFavouritesFirst(
      ordered.map((row) => row.exercise),
      favouriteIds,
    );
    const byId = new Map(ordered.map((row) => [row.exercise.id, row]));
    return favourited.map((exercise) => byId.get(exercise.id)!);
  }, [catalog, category, favouriteIds, hiddenIds, libraryShow, query, selectedIds, split]);

  const estimate = useMemo(
    () =>
      estimateWorkout(
        selected.map((exercise) => ({
          name: exercise.name,
          category: exercise.category,
          targetSets: parseSets(exercise.targetSets) ?? 0,
          supersetId: exercise.supersetId,
        })),
      ),
    [selected],
  );

  const summaryText = [
    name.trim() || 'Workout',
    ...(format === 'for_time' ? ['For Time'] : []),
    `${estimate.minutes} min`,
    `~${estimate.calories} kcal`,
    `${selected.length} exercise${selected.length === 1 ? '' : 's'}`,
  ].join(' · ');

  const globalReady =
    visibility !== 'global' || canPublishTrainGlobal({ level, goal, equipment });
  const canSubmit = selected.length > 0 && globalReady && !busy;

  function focusProblem(kind: 'name' | 'exercise', key?: string) {
    if (kind === 'name') {
      setDetailsOpen(true);
      if (!split) setMobilePane('details');
      setHighlightKey(null);
      requestAnimationFrame(() => nameRef.current?.focus());
      return;
    }
    if (!split) setMobilePane('workout');
    setHighlightKey(key ?? null);
    if (key) setOpenKey(key);
    requestAnimationFrame(() => {
      if (!key) return;
      const node = rowNodes.current[key] as { scrollIntoView?: (opts: object) => void } | null;
      node?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    });
  }

  function openLibrary() {
    setPreview(null);
    setPairFrom(null);
    setSwapFrom(null);
    setReturnToWorkout(false);
    if (!split) setMobilePane('library');
  }

  function builtFromLibrary(exercise: LibraryExercise): Omit<BuiltExercise, 'key' | 'note' | 'personalNote' | 'supersetId'> {
    const nextCategory = remixCategoryOf(exercise);
    const preferred = trackingPrefs.get(exercise.id);
    const targetUnit =
      preferred ??
      inferTracking({
        name: exercise.name,
        category: nextCategory ?? exercise.category,
        canonicalKey: exercise.canonicalKey,
        instructions: exercise.instructions,
      });
    const trackingDefaults = defaultTrackingTargets(targetUnit);
    const repsDefaults = getRemixDefaultsForCategory(nextCategory ?? '');
    return {
      exerciseId: exercise.id,
      name: exercise.name,
      category: nextCategory,
      targetUnit,
      targetSets:
        targetUnit === 'reps' ? String(repsDefaults.sets) : String(trackingDefaults.targetSets),
      targetReps:
        targetUnit === 'reps'
          ? repsDefaults.reps
          : amountRawFromSeed(
              {
                exerciseId: exercise.id,
                name: exercise.name,
                tracking: trackingDefaults.tracking,
                targetUnit,
                targetSets: trackingDefaults.targetSets,
                targetReps: trackingDefaults.targetReps,
                targetDurationSec: trackingDefaults.targetDurationSec,
                targetDistanceKm: trackingDefaults.targetDistanceKm,
              },
              targetUnit,
            ),
      distanceRaw: '',
      restRaw: targetUnit === 'sec' ? String(trackingDefaults.targetDurationSec ?? 30) : '',
      targetWeight: null,
      targetEffort: null,
      targetRpe: null,
    };
  }

  function addExercise(exercise: LibraryExercise) {
    if (!editable) return;
    const built = builtFromLibrary(exercise);
    setSelected((rows) => {
      if (rows.some((row) => row.exerciseId === exercise.id)) return rows;
      return [
        ...rows,
        {
          key: exercise.id,
          ...built,
          note: '',
          personalNote: '',
          supersetId: null,
        },
      ];
    });
    setOpenKey(exercise.id);
    setPreview(null);
  }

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

  async function toggleHideExercise(exerciseId: string) {
    if (!userId) return;
    const isHidden = hiddenIds.has(exerciseId);
    setHiddenIds((current) => {
      const next = new Set(current);
      if (isHidden) next.delete(exerciseId);
      else next.add(exerciseId);
      return next;
    });
    try {
      if (isHidden) await unhideExercise({ exerciseId, userId });
      else await hideExercise({ exerciseId, userId });
    } catch (err: unknown) {
      setHiddenIds((current) => {
        const next = new Set(current);
        if (isHidden) next.add(exerciseId);
        else next.delete(exerciseId);
        return next;
      });
      setError(err instanceof Error ? err.message : 'Could not update hide');
    }
  }

  function swapExercise(key: string, exercise: LibraryExercise) {
    if (!editable) return;
    const built = builtFromLibrary(exercise);
    setSelected((rows) => {
      if (rows.some((row) => row.exerciseId === exercise.id && row.key !== key)) return rows;
      const next = rows.map((row) => {
        if (row.key !== key) return row;
        const sameUnit = row.targetUnit === built.targetUnit;
        return {
          ...row,
          key: exercise.id,
          exerciseId: built.exerciseId,
          name: built.name,
          category: built.category,
          targetUnit: built.targetUnit,
          targetSets: sameUnit ? row.targetSets : built.targetSets,
          targetReps: sameUnit ? row.targetReps : built.targetReps,
          distanceRaw: sameUnit && built.targetUnit === 'min' ? row.distanceRaw : '',
          restRaw: sameUnit ? row.restRaw : built.restRaw,
          targetWeight: sameUnit ? row.targetWeight : null,
          targetEffort: sameUnit ? row.targetEffort : null,
          targetRpe: sameUnit ? row.targetRpe : null,
        };
      });
      void persistPersonal(next, workoutNote);
      return normalizeSupersets(next);
    });
    setPairFrom((current) => (current === key ? exercise.id : current));
    setOpenKey((current) => (current === key ? exercise.id : current));
    setSwapFrom(null);
    setPreview(null);
    if (!split) setMobilePane('workout');
  }

  function pickLibraryExercise(exercise: LibraryExercise) {
    if (swapFrom) {
      swapExercise(swapFrom, exercise);
      return;
    }
    addExercise(exercise);
  }

  function beginSwap(key: string) {
    if (!editable) return;
    setPairFrom(null);
    setSwapFrom(key);
    setPreview(null);
    if (!split) setMobilePane('library');
  }

  function removeExercise(key: string) {
    setPairFrom((current) => (current === key ? null : current));
    setSwapFrom((current) => (current === key ? null : current));
    setSelected((rows) => {
      const next = normalizeSupersets(rows.filter((row) => row.key !== key));
      void persistPersonal(next, workoutNote);
      return next;
    });
  }

  function removeLibraryExercise(exerciseId: string) {
    if (!editable) return;
    const row = selected.find((item) => item.exerciseId === exerciseId);
    if (row) removeExercise(row.key);
  }

  function moveExercise(key: string, direction: -1 | 1) {
    if (!editable) return;
    setSelected((rows) => {
      const clusters = clusterExercises(rows);
      const from = clusters.findIndex((cluster) => cluster.indices.some((index) => rows[index]?.key === key));
      const to = from + direction;
      if (from < 0 || to < 0 || to >= clusters.length) return rows;
      const ordered = clusters.map((cluster) => cluster.indices.map((index) => rows[index]!));
      const [moved] = ordered.splice(from, 1);
      if (!moved) return rows;
      ordered.splice(to, 0, moved);
      const next = normalizeSupersets(ordered.flat());
      void persistPersonal(next, workoutNote);
      return next;
    });
  }

  function pairWith(targetKey: string) {
    setSelected((rows) => {
      const sourceIndex = rows.findIndex((row) => row.key === pairFrom);
      const targetIndex = rows.findIndex((row) => row.key === targetKey);
      if (sourceIndex < 0 || targetIndex < 0) return rows;
      const next = linkSuperset(rows, sourceIndex, targetIndex, nextSupersetId);
      void persistPersonal(next, workoutNote);
      return next;
    });
    setPairFrom(null);
  }

  function unlink(key: string) {
    setSelected((rows) => {
      const index = rows.findIndex((row) => row.key === key);
      if (index < 0) return rows;
      const next = unlinkSuperset(rows, index);
      void persistPersonal(next, workoutNote);
      return next;
    });
  }

  async function persistPersonal(rows: BuiltExercise[], mine: string) {
    if (!onPersonalNotes) return;
    try {
      await onPersonalNotes([
        { position: -1, body: mine },
        ...rows.map((row, position) => ({ position, body: row.personalNote })),
      ]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save your note');
    }
  }

  async function removeWorkout() {
    if (!onDelete || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onDelete();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete workout');
    } finally {
      setBusy(false);
    }
  }

  async function submit(start: boolean) {
    if (!canSubmit) return;
    if (!name.trim()) {
      setError('Add a workout name');
      focusProblem('name');
      return;
    }
    const forTimeRounds = format === 'for_time' ? parseSets(roundsRaw) : null;
    if (format === 'for_time' && forTimeRounds === null) {
      setError('Rounds 1–20');
      return;
    }
    const capMin = capRaw.trim() ? Number.parseInt(capRaw, 10) : null;
    if (format === 'for_time' && capMin !== null && (!Number.isFinite(capMin) || capMin < 1 || capMin > 240)) {
      setError('Time cap 1–240 minutes');
      return;
    }
    for (const exercise of selected) {
      if (parseSets(exercise.targetSets) === null) {
        setError(`Sets 1–20 for ${exerciseTitle(exercise.name)}`);
        focusProblem('exercise', exercise.key);
        return;
      }
      if (!amountValid(exercise.targetUnit, exercise.targetReps)) {
        const label =
          exercise.targetUnit === 'reps'
            ? 'Reps'
            : exercise.targetUnit === 'sec'
              ? 'Seconds 5–3600'
              : exercise.targetUnit === 'min'
                ? 'Minutes 1–1440'
                : exercise.targetUnit === 'km'
                  ? 'Km 0.01–999'
                  : 'Metres 1–99999';
        setError(`${label} for ${exerciseTitle(exercise.name)}`);
        focusProblem('exercise', exercise.key);
        return;
      }
      if (exercise.targetUnit === 'sec' && !restValid(exercise.restRaw)) {
        setError(`Rest seconds 0–3600 for ${exerciseTitle(exercise.name)}`);
        focusProblem('exercise', exercise.key);
        return;
      }
      if (exercise.targetUnit === 'min') {
        const kmRaw = exercise.distanceRaw.trim();
        if (kmRaw) {
          const km = Number.parseFloat(kmRaw);
          if (!Number.isFinite(km) || km < 0.01 || km > 999) {
            setError(`Km 0.01–999 for ${exerciseTitle(exercise.name)}`);
            focusProblem('exercise', exercise.key);
            return;
          }
        }
      }
    }
    setBusy(true);
    setError(null);
    setHighlightKey(null);
    try {
      const share = normalizeTrainShare(visibility as TrainVisibility, personIds, buddyUserIds);
      await onSubmit({
        name: name.trim(),
        visibility: share.visibility,
        personIds: share.personIds,
        buddyUserIds: share.buddyUserIds,
        level,
        goal,
        equipment,
        splitId: meta.splitId,
        durationMin: estimate.minutes > 0 ? estimate.minutes : meta.durationMin,
        format,
        timeCapSec: format === 'for_time' && capMin !== null ? capMin * 60 : null,
        exercises: selected.map((exercise) => {
          // For Time: every exercise runs once per round.
          const sets = forTimeRounds ?? parseSets(exercise.targetSets)!;
          const unit = exercise.targetUnit;
          if (unit === 'min') {
            const minutes = Number.parseInt(exercise.targetReps.trim(), 10);
            const kmRaw = exercise.distanceRaw.trim();
            const km = kmRaw ? Number.parseFloat(kmRaw) : null;
            const compat = trackingCompatTargets({
              tracking: 'time',
              targetUnit: 'min',
              targetSets: sets,
              targetReps: `${minutes} min`,
              targetDurationSec: minutes * 60,
              targetDistanceKm: km != null && Number.isFinite(km) ? km : null,
            });
            return {
              exerciseId: exercise.exerciseId,
              name: exercise.name,
              tracking: compat.tracking,
              targetUnit: compat.targetUnit,
              targetSets: compat.targetSets,
              targetReps: compat.targetReps,
              targetDurationSec: compat.targetDurationSec,
              targetDistanceKm: compat.targetDistanceKm,
              targetWeight: exercise.targetWeight,
              targetEffort: exercise.targetEffort,
              targetRpe: exercise.targetRpe,
              note: exercise.note.trim().slice(0, 160),
              supersetId: exercise.supersetId,
            };
          }
          if (unit === 'sec') {
            const seconds = Number.parseInt(exercise.targetReps.trim(), 10);
            const compat = trackingCompatTargets({
              tracking: 'intervals',
              targetUnit: 'sec',
              targetSets: sets,
              targetReps: `${seconds} s`,
              targetDurationSec: seconds,
              targetDistanceKm: null,
            });
            return {
              exerciseId: exercise.exerciseId,
              name: exercise.name,
              tracking: compat.tracking,
              targetUnit: compat.targetUnit,
              targetSets: compat.targetSets,
              targetReps: compat.targetReps,
              targetDurationSec: compat.targetDurationSec,
              targetRestSec: Number.parseInt(exercise.restRaw.trim(), 10),
              targetDistanceKm: null,
              targetWeight: exercise.targetWeight,
              targetEffort: exercise.targetEffort,
              targetRpe: exercise.targetRpe,
              note: exercise.note.trim().slice(0, 160),
              supersetId: exercise.supersetId,
            };
          }
          if (unit === 'km') {
            const km = Number.parseFloat(exercise.targetReps.trim());
            const compat = trackingCompatTargets({
              tracking: 'distance',
              targetUnit: 'km',
              targetSets: sets,
              targetReps: `${km} km`,
              targetDurationSec: null,
              targetDistanceKm: km,
            });
            return {
              exerciseId: exercise.exerciseId,
              name: exercise.name,
              tracking: compat.tracking,
              targetUnit: compat.targetUnit,
              targetSets: compat.targetSets,
              targetReps: compat.targetReps,
              targetDurationSec: null,
              targetDistanceKm: compat.targetDistanceKm,
              targetWeight: exercise.targetWeight,
              targetEffort: exercise.targetEffort,
              targetRpe: exercise.targetRpe,
              note: exercise.note.trim().slice(0, 160),
              supersetId: exercise.supersetId,
            };
          }
          if (unit === 'm') {
            const metres = Number.parseInt(exercise.targetReps.trim(), 10);
            const compat = trackingCompatTargets({
              tracking: 'distance',
              targetUnit: 'm',
              targetSets: sets,
              targetReps: `${metres} m`,
              targetDurationSec: null,
              targetDistanceKm: metres / 1000,
            });
            return {
              exerciseId: exercise.exerciseId,
              name: exercise.name,
              tracking: compat.tracking,
              targetUnit: compat.targetUnit,
              targetSets: compat.targetSets,
              targetReps: compat.targetReps,
              targetDurationSec: null,
              targetDistanceKm: compat.targetDistanceKm,
              targetWeight: exercise.targetWeight,
              targetEffort: exercise.targetEffort,
              targetRpe: exercise.targetRpe,
              note: exercise.note.trim().slice(0, 160),
              supersetId: exercise.supersetId,
            };
          }
          return {
            exerciseId: exercise.exerciseId,
            name: exercise.name,
            tracking: 'reps' as const,
            targetUnit: 'reps' as const,
            targetSets: sets,
            targetReps: normaliseRepsTarget(exercise.targetReps),
            targetDurationSec: null,
            targetDistanceKm: null,
            targetWeight: exercise.targetWeight,
            targetEffort: exercise.targetEffort,
            targetRpe: exercise.targetRpe,
            note: exercise.note.trim().slice(0, 160),
            supersetId: exercise.supersetId,
          };
        }),
        start,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save workout');
    } finally {
      setBusy(false);
    }
  }

  const visibilityControls = (
    <>
      <VisibilityPicker
        value={visibility}
        options={visibilityOptions}
        editable={editable}
        onChange={(next) => {
          if (editable) setVisibility(next);
        }}
      />
      {visibility === 'people' ? (
        <OptionTiles
          rows={people.map((person) => {
            const on = personIds.includes(person.id);
            return {
              key: person.id,
              label: person.name,
              active: on,
              onPress: editable
                ? () =>
                    setPersonIds((current) =>
                      on ? current.filter((id) => id !== person.id) : [...current, person.id],
                    )
                : undefined,
            };
          })}
        />
      ) : null}
      {visibility === 'buddies_selected' ? (
        <OptionTiles
          rows={buddies.map((buddy) => {
            const on = buddyUserIds.includes(buddy.id);
            return {
              key: buddy.id,
              label: buddy.name,
              active: on,
              onPress: editable
                ? () =>
                    setBuddyUserIds((current) =>
                      on ? current.filter((id) => id !== buddy.id) : [...current, buddy.id],
                    )
                : undefined,
            };
          })}
        />
      ) : null}
      {visibility === 'global' ? (
        <View style={styles.globalTags}>
          <OptionTiles
            label="Level"
            rows={TRAIN_GLOBAL_LEVELS.map((value) => ({
              key: value,
              label: trainGlobalLevelLabel(value),
              active: level === value,
              onPress: editable ? () => setLevel(value) : undefined,
            }))}
          />
          <OptionTiles
            label="Goal"
            rows={TRAIN_GLOBAL_GOALS.map((value) => ({
              key: value,
              label: trainGlobalGoalLabel(value),
              active: goal === value,
              onPress: editable ? () => setGoal(value) : undefined,
            }))}
          />
          <OptionTiles
            label="Equipment"
            rows={TRAIN_GLOBAL_EQUIPMENT.map((value) => {
              const on = equipment.includes(value);
              return {
                key: value,
                label: trainGlobalEquipmentLabel(value),
                active: on,
                onPress: editable
                  ? () =>
                      setEquipment((current) =>
                        on ? current.filter((item) => item !== value) : [...current, value],
                      )
                  : undefined,
              };
            })}
          />
        </View>
      ) : null}
    </>
  );

  const detailsFields = (
    <>
      <Field
        value={name}
        onChangeText={setName}
        placeholder="Workout name"
        editable={editable}
        inputRef={nameRef}
      />
      <OptionTiles
        label="Format"
        rows={[
          {
            key: 'standard',
            label: 'Standard',
            active: format === 'standard',
            onPress: editable ? () => setFormat('standard') : undefined,
          },
          {
            key: 'for_time',
            label: 'For Time',
            active: format === 'for_time',
            onPress: editable ? () => setFormat('for_time') : undefined,
          },
        ]}
      />
      {format === 'for_time' ? (
        <View style={styles.formatRow}>
          <View style={styles.formatCell}>
            <Text style={styles.section}>Rounds</Text>
            <Field
              value={roundsRaw}
              onChangeText={(value) => {
                const digits = value.replace(/[^\d]/g, '').slice(0, 2);
                setRoundsRaw(digits);
                const rounds = parseSets(digits);
                if (rounds !== null) {
                  setSelected((current) => current.map((row) => ({ ...row, targetSets: String(rounds) })));
                }
              }}
              keyboard="numeric"
              editable={editable}
              compact
            />
          </View>
          <View style={styles.formatCell}>
            <Text style={styles.section}>Time cap (min)</Text>
            <Field
              value={capRaw}
              onChangeText={(value) => setCapRaw(value.replace(/[^\d]/g, '').slice(0, 3))}
              placeholder="None"
              keyboard="numeric"
              editable={editable}
              compact
            />
          </View>
        </View>
      ) : null}
      {visibilityControls}
      {onPersonalNotes ? (
        <NoteLine
          label="Mine"
          value={workoutNote}
          editable
          maxLength={280}
          onSave={(bodyText) => {
            setWorkoutNote(bodyText);
            void persistPersonal(selected, bodyText);
          }}
        />
      ) : null}
    </>
  );

  const selectedList = (
    <ScrollView
      style={styles.selectedScrollSplit}
      contentContainerStyle={styles.selectedContent}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled">
      {selected.length === 0 ? <Text style={styles.empty}>No exercises</Text> : null}
      {clusterExercises(selected).map((cluster, clusterIndex, clusters) => {
        const rows = cluster.indices.map((index) => selected[index]).filter((exercise): exercise is BuiltExercise => Boolean(exercise));
        const cards = rows.map((exercise, part) => {
          const info =
            (exercise.exerciseId ? library.find((item) => item.id === exercise.exerciseId) : undefined) ??
            library.find((item) => item.name.toLowerCase() === exercise.name.toLowerCase());
          if (!editable && !onPersonalNotes) {
            return (
              <View key={exercise.key} style={styles.selectedRow}>
                <Text style={styles.selectedTitle}>
                  {exerciseTitle(exercise.name)}
                  {cluster.type === 'superset' ? ` · Part ${part + 1}` : ''}
                </Text>
                <Text style={styles.meta}>{targetText(exercise)}</Text>
                {exercise.personalNote ? (
                  <NoteLine label="Mine" value={exercise.personalNote} editable={false} onSave={() => undefined} />
                ) : null}
              </View>
            );
          }
          return (
            <SelectedExercise
              key={exercise.key}
              exercise={exercise}
              part={cluster.type === 'superset' ? part + 1 : null}
              pairing={pairFrom !== null}
              swapping={swapFrom !== null}
              isSource={pairFrom === exercise.key || swapFrom === exercise.key}
              highlighted={highlightKey === exercise.key}
              open={openKey === exercise.key}
              onToggle={() => setOpenKey((current) => (current === exercise.key ? null : exercise.key))}
              editable={editable}
              canPair={selected.length > 1}
              canMoveUp={clusterIndex > 0}
              canMoveDown={clusterIndex < clusters.length - 1}
              rowRef={(node) => {
                rowNodes.current[exercise.key] = node;
              }}
              onDetails={() => {
                if (!info) return;
                if (split && preview?.id === info.id) {
                  setPreview(null);
                  return;
                }
                setReturnToWorkout(!split);
                setPreview(info);
                if (!split) setMobilePane('library');
              }}
              detailsReady={Boolean(info)}
              onRemove={() => removeExercise(exercise.key)}
              onMoveUp={() => moveExercise(exercise.key, -1)}
              onMoveDown={() => moveExercise(exercise.key, 1)}
              onSwap={() => beginSwap(exercise.key)}
              onCancelSwap={() => setSwapFrom(null)}
              onSuperset={() => {
                setSwapFrom(null);
                setPairFrom(exercise.key);
              }}
              onCancelPair={() => setPairFrom(null)}
              onPair={() => pairWith(exercise.key)}
              onUnlink={() => unlink(exercise.key)}
              onUnit={(targetUnit, applyToLibrary) => {
                const defaults = defaultTrackingTargets(targetUnit);
                const repsDefaults = getRemixDefaultsForCategory(exercise.category ?? '');
                setSelected((current) =>
                  current.map((row) =>
                    row.key === exercise.key
                      ? {
                          ...row,
                          targetUnit,
                          targetSets:
                            targetUnit === 'reps'
                              ? String(repsDefaults.sets)
                              : String(defaults.targetSets),
                          targetReps:
                            targetUnit === 'reps'
                              ? repsDefaults.reps
                              : amountRawFromSeed(
                                  {
                                    exerciseId: row.exerciseId,
                                    name: row.name,
                                    tracking: defaults.tracking,
                                    targetUnit,
                                    targetSets: defaults.targetSets,
                                    targetReps: defaults.targetReps,
                                    targetDurationSec: defaults.targetDurationSec,
                                    targetDistanceKm: defaults.targetDistanceKm,
                                  },
                                  targetUnit,
                                ),
                          distanceRaw: targetUnit === 'min' ? row.distanceRaw : '',
                          restRaw:
                            targetUnit === 'sec'
                              ? row.restRaw || String(defaults.targetDurationSec ?? 30)
                              : '',
                        }
                      : row,
                  ),
                );
                if (!applyToLibrary || !userId) return;
                const previousPref = trackingPrefs.get(exercise.exerciseId);
                setTrackingPrefs((current) => {
                  const next = new Map(current);
                  next.set(exercise.exerciseId, targetUnit);
                  return next;
                });
                void upsertExerciseTrackingPref({
                  exerciseId: exercise.exerciseId,
                  userId,
                  targetUnit,
                }).catch((err: unknown) => {
                  setTrackingPrefs((current) => {
                    const next = new Map(current);
                    if (previousPref) next.set(exercise.exerciseId, previousPref);
                    else next.delete(exercise.exerciseId);
                    return next;
                  });
                  setError(err instanceof Error ? err.message : 'Could not save library default');
                });
              }}
              onSets={(value) => {
                const targetSets = value.replace(/[^\d]/g, '');
                setSelected((current) => current.map((row) => (row.key === exercise.key ? { ...row, targetSets } : row)));
              }}
              onReps={(targetReps) => {
                setSelected((current) => current.map((row) => (row.key === exercise.key ? { ...row, targetReps } : row)));
              }}
              onDistance={(distanceRaw) => {
                setSelected((current) => current.map((row) => (row.key === exercise.key ? { ...row, distanceRaw } : row)));
              }}
              onRest={(restRaw) => {
                setSelected((current) => current.map((row) => (row.key === exercise.key ? { ...row, restRaw } : row)));
              }}
              onEffort={(targetEffort) => {
                setSelected((current) => current.map((row) => (row.key === exercise.key ? { ...row, targetEffort } : row)));
              }}
              onPersonalNote={
                onPersonalNotes
                  ? (bodyText) => {
                      setSelected((current) => {
                        const next = current.map((row) =>
                          row.key === exercise.key ? { ...row, personalNote: bodyText } : row,
                        );
                        void persistPersonal(next, workoutNote);
                        return next;
                      });
                    }
                  : undefined
              }
            />
          );
        });
        if (cluster.type === 'single') return cards;
        return (
          <View key={rows.map((exercise) => exercise.key).join('-')} style={styles.superset}>
            <Text style={styles.supersetLabel}>Superset</Text>
            {cards}
          </View>
        );
      })}
    </ScrollView>
  );

  const libraryPane = (
    <View style={styles.pane}>
      <View style={styles.sectionRow}>
        <Text style={styles.section}>{swapFrom ? 'Swap exercise' : 'Add exercises'}</Text>
        {swapFrom ? (
          <TextAction label="Cancel" onPress={() => setSwapFrom(null)} />
        ) : libraryReady ? (
          <Text style={styles.count}>{matches.length.toLocaleString()}</Text>
        ) : null}
      </View>
      <SearchField value={query} onChangeText={setQuery} placeholder="Search exercises" />
      <View style={styles.filters}>
        <FilterBar>
          <FilterDropdown
            id="muscle"
            label="Muscle"
            value={category}
            valueLabel={category || 'All'}
            open={openMenu === 'muscle'}
            options={[{ value: '' as const, label: 'All' }, ...REMIX_CATEGORIES.map((item) => ({ value: item, label: item }))]}
            active={category !== ''}
            onToggle={toggleMenu}
            onSelect={pick(setCategory)}
          />
          <FilterDropdown
            id="show"
            label="Show"
            value={libraryShow}
            valueLabel={
              libraryShow === 'favourites'
                ? `Favourites (${favouriteIds.size})`
                : libraryShow === 'workout'
                  ? `In workout (${selectedIds.size})`
                  : libraryShow === 'hidden'
                    ? `Hidden (${hiddenIds.size})`
                    : 'All'
            }
            open={openMenu === 'show'}
            options={[
              { value: 'all' as const, label: 'All' },
              { value: 'favourites' as const, label: 'Favourites' },
              { value: 'workout' as const, label: 'In workout' },
              { value: 'hidden' as const, label: 'Hidden' },
            ]}
            active={libraryShow !== 'all'}
            onToggle={toggleMenu}
            onSelect={pick(setLibraryShow)}
          />
          {editable && userId && !swapFrom ? (
            <TrainButton label="Add custom exercise" tone="ghost" compact onPress={() => setCustomOpen(true)} />
          ) : null}
        </FilterBar>
      </View>
      <View style={[styles.listWrap, split && preview ? styles.listWrapSplit : null]}>
        {preview && split ? (
          <View style={styles.previewDock}>
            <ExercisePreview
              exercise={preview}
              editable={editable && !selectedIds.has(preview.id)}
              actionLabel={swapFrom ? 'Swap' : 'Add to workout'}
              favourite={favouriteIds.has(preview.id)}
              hidden={hiddenIds.has(preview.id)}
              onToggleFavourite={userId ? () => void toggleFavouriteExercise(preview.id) : undefined}
              onToggleHide={userId ? () => void toggleHideExercise(preview.id) : undefined}
              onClose={() => setPreview(null)}
              onAdd={() => pickLibraryExercise(preview)}
            />
          </View>
        ) : null}
        {preview && !split ? (
          <ExercisePreview
            exercise={preview}
            editable={editable && !selectedIds.has(preview.id)}
            actionLabel={swapFrom ? 'Swap' : 'Add to workout'}
            favourite={favouriteIds.has(preview.id)}
            hidden={hiddenIds.has(preview.id)}
            onToggleFavourite={userId ? () => void toggleFavouriteExercise(preview.id) : undefined}
            onToggleHide={userId ? () => void toggleHideExercise(preview.id) : undefined}
            onClose={() => {
              setPreview(null);
              if (returnToWorkout) {
                setReturnToWorkout(false);
                setMobilePane('workout');
              }
            }}
            onAdd={() => pickLibraryExercise(preview)}
          />
        ) : !libraryReady && !error ? (
          <LoadingState label="Loading exercises" />
        ) : (
          <FlatList
            data={matches}
            keyExtractor={(row) => row.exercise.id}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            contentContainerStyle={styles.listContent}
            initialNumToRender={16}
            windowSize={8}
            ListEmptyComponent={
              <Text style={styles.empty}>
                {libraryShow === 'workout'
                  ? 'Nothing added yet'
                  : libraryShow === 'favourites'
                    ? 'No favourites'
                    : libraryShow === 'hidden'
                      ? 'No hidden exercises'
                      : 'No exercises'}
              </Text>
            }
            renderItem={({ item }) => {
              const taken = selectedIds.has(item.exercise.id);
              const removable = taken && editable && !swapFrom;
              const isFavourite = favouriteIds.has(item.exercise.id);
              const line = taken
                ? 'In workout'
                : [item.category, prettyLabel(item.exercise.equipment)].filter(Boolean).join(' · ');
              return (
                <View style={styles.libraryRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      removable
                        ? `Remove ${exerciseTitle(item.exercise.name)}`
                        : taken
                        ? `${exerciseTitle(item.exercise.name)} selected`
                        : editable
                          ? swapFrom
                            ? `Swap for ${exerciseTitle(item.exercise.name)}`
                            : `Add ${exerciseTitle(item.exercise.name)}`
                          : exerciseTitle(item.exercise.name)
                    }
                    disabled={!editable || (taken && !removable)}
                    onPress={() =>
                      removable ? removeLibraryExercise(item.exercise.id) : pickLibraryExercise(item.exercise)
                    }
                    style={({ pressed }) => [
                      styles.libraryCopy,
                      taken && styles.libraryTaken,
                      pressed && editable && !taken && styles.pressed,
                    ]}>
                    <Text style={[styles.exerciseName, taken && styles.takenName]} numberOfLines={2}>
                      {isFavourite ? '★ ' : ''}
                      {exerciseTitle(item.exercise.name)}
                    </Text>
                    {line ? <Text style={[styles.meta, taken && styles.takenName]}>{line}</Text> : null}
                  </Pressable>
                  {userId ? (
                    <TextAction
                      label={isFavourite ? '★' : '☆'}
                      tone="accent"
                      onPress={() => void toggleFavouriteExercise(item.exercise.id)}
                    />
                  ) : null}
                  {removable ? (
                    <TrainButton label="Remove" tone="danger" compact onPress={() => removeLibraryExercise(item.exercise.id)} />
                  ) : null}
                  {userId && libraryShow === 'hidden' ? (
                    <TrainButton
                      label="Unhide"
                      tone="ghost"
                      compact
                      onPress={() => void toggleHideExercise(item.exercise.id)}
                    />
                  ) : null}
                  <TrainButton
                    label="Details"
                    onPress={() => {
                      if (preview?.id === item.exercise.id) {
                        setPreview(null);
                        setReturnToWorkout(false);
                        return;
                      }
                      setReturnToWorkout(false);
                      setPreview(item.exercise);
                    }}
                  />
                </View>
              );
            }}
          />
        )}
      </View>
    </View>
  );

  const body = (
    <View
      style={[
        styles.column,
        presentation === 'modal' && styles.columnModal,
        !split && styles.columnCompact,
      ]}>
      {onClose ? (
        <View style={[styles.head, !split && styles.headCompact]}>
          <Text style={[styles.title, !split && styles.titleCompact]} numberOfLines={1}>
            {presentation === 'modal'
              ? editable
                ? 'Build workout'
                : name.trim() || 'Workout'
              : name.trim() || 'Workout'}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={presentation === 'modal' ? 'Close' : `Back to ${closeLabel ?? 'previous page'}`}>
            <Text style={styles.close}>{presentation === 'modal' ? 'Close' : closeLabel ? `← ${closeLabel}` : 'Back'}</Text>
          </Pressable>
        </View>
      ) : null}
      <ErrorBanner message={error} />
      <Text style={styles.summaryStrip} numberOfLines={1}>
        {summaryText}
      </Text>
      {!editable ? (
        <View style={[styles.selectedBlock, styles.selectedBlockSplit]}>{selectedList}</View>
      ) : (
        <>
          {!split ? (
            <Segmented
              compact
              value={mobilePane}
              options={[
                { value: 'details', label: 'Details' },
                { value: 'workout', label: 'Workout' },
                { value: 'library', label: 'Library' },
              ]}
              onChange={setMobilePane}
            />
          ) : null}
          <View style={split ? styles.split : styles.stack}>
            {split || mobilePane === 'workout' || mobilePane === 'details' ? (
              <View style={split ? [styles.pane, styles.paneLeft] : styles.pane}>
                {split ? (
                  <View style={styles.detailsPanel}>
                    <Pressable
                      onPress={() => setDetailsOpen((open) => !open)}
                      accessibilityRole="button"
                      accessibilityState={{ expanded: detailsOpen }}
                      style={styles.detailsToggle}>
                      <Text style={styles.section}>Details</Text>
                      <Text style={styles.count}>{detailsOpen ? 'Hide' : 'Show'}</Text>
                    </Pressable>
                    {detailsOpen ? detailsFields : null}
                  </View>
                ) : null}
                {!split && mobilePane === 'details' ? (
                  <ScrollView contentContainerStyle={styles.detailsContent} keyboardShouldPersistTaps="handled">
                    {detailsFields}
                  </ScrollView>
                ) : null}
                {split || mobilePane === 'workout' ? (
                  <View style={[styles.selectedBlock, styles.selectedBlockSplit]}>
                    {selectedList}
                    {editable && !split ? (
                      <TrainButton label="Add exercise" block onPress={openLibrary} disabled={busy} />
                    ) : null}
                  </View>
                ) : null}
              </View>
            ) : null}
            {split || mobilePane === 'library' ? libraryPane : null}
          </View>
        </>
      )}
      <View
        style={[
          styles.footer,
          !editable && styles.footerViewer,
          { paddingBottom: Math.max(insets.bottom, 8) },
        ]}>
        {editable && onDelete ? (
          <TrainButton label="Delete" tone="danger" compact={narrow} onPress={() => void removeWorkout()} disabled={busy} />
        ) : null}
        {editable && onShare ? (
          <TrainButton label="Share" tone="ghost" compact={narrow} onPress={onShare} disabled={busy} />
        ) : null}
        {onCopy ? (
          <TrainButton
            label={narrow ? 'Copy' : 'Copy to my workouts'}
            tone="ghost"
            compact={narrow}
            onPress={() => {
              void Promise.resolve(onCopy()).catch((err: unknown) => {
                setError(err instanceof Error ? err.message : 'Could not copy workout');
              });
            }}
            disabled={busy}
          />
        ) : null}
        <View style={styles.footerActions}>
          {editable && onClose ? (
            <TrainButton
              label={presentation === 'modal' ? 'Cancel' : 'Back'}
              tone="ghost"
              fill
              compact={narrow}
              onPress={onClose}
              disabled={busy}
            />
          ) : null}
          {editable ? (
            <TrainButton
              label="Save"
              tone={saveOnly ? 'accent' : 'ghost'}
              fill
              compact={narrow}
              disabled={!canSubmit}
              onPress={() => void submit(false)}
            />
          ) : null}
          {!editable && onEdit ? (
            <TrainButton label="Edit" fill compact={narrow} onPress={onEdit} />
          ) : null}
          {(editable || !onEdit) && !saveOnly ? (
            <TrainButton label="Start" fill compact={narrow} disabled={!canSubmit} onPress={() => void submit(true)} />
          ) : null}
        </View>
      </View>
    </View>
  );

  const form =
    userId ? (
      <CustomExerciseForm
        visible={customOpen}
        onClose={() => setCustomOpen(false)}
        seedName={query}
        catalog={library}
        groups={groups}
        userId={userId}
        householdId={activeHousehold?.id ?? null}
        canManageHousehold={canManageHousehold || role === 'owner' || role === 'admin'}
        isStaff={staff.isStaff}
        onPickExisting={(exerciseId) => {
          const existing = library.find((row) => row.id === exerciseId);
          if (existing) addExercise(existing);
        }}
        onSaved={(exerciseId) => {
          void ensureLibrary(true).then((rows) => {
            setLibrary(rows);
            setLibraryReady(true);
            const created = rows.find((row) => row.id === exerciseId);
            if (created) addExercise(created);
          });
        }}
      />
    ) : null;

  if (presentation === 'page') {
    return (
      <TrainPage>
        {body}
        {form}
      </TrainPage>
    );
  }
  if (!onClose) {
    return (
      <>
        {body}
        {form}
      </>
    );
  }
  return (
    <>
      <BuilderModal onClose={onClose}>{body}</BuilderModal>
      {form}
    </>
  );
}

function BuilderModal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const { mode } = useExperienceMode();
  const desktop = mode === 'desktop';
  const { height, width } = useWindowDimensions();
  // Mobile sheets portal into the phone frame in preview — size to the host, not the desktop window.
  return (
    <AppModal visible transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable style={[styles.backdrop, desktop && styles.backdropDesktop]} onPress={onClose}>
        <Pressable
          accessibilityViewIsModal
          onPress={() => undefined}
          style={[
            styles.card,
            desktop
              ? [styles.cardDesktop, { width: width - 48, height: Math.round(height * 0.9) }]
              : styles.cardMobile,
          ]}>
          {children}
        </Pressable>
      </Pressable>
    </AppModal>
  );
}

function IconButton({
  label,
  glyph,
  tone,
  compact = false,
  onPress,
}: {
  label: string;
  glyph: string;
  tone: 'add' | 'info' | 'remove';
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.icon,
        compact && styles.iconCompact,
        tone === 'add' && styles.iconAdd,
        tone === 'info' && styles.iconInfo,
        tone === 'remove' && styles.iconRemove,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.iconGlyph, tone === 'add' && styles.iconGlyphAdd, tone === 'remove' && styles.iconGlyphRemove]}>{glyph}</Text>
    </Pressable>
  );
}

function ExercisePreview({
  exercise,
  editable,
  actionLabel = 'Add to workout',
  favourite = false,
  hidden = false,
  onToggleFavourite,
  onToggleHide,
  onClose,
  onAdd,
}: {
  exercise: LibraryExercise;
  editable: boolean;
  actionLabel?: string;
  favourite?: boolean;
  hidden?: boolean;
  onToggleFavourite?: () => void;
  onToggleHide?: () => void;
  onClose: () => void;
  onAdd: () => void;
}) {
  const facts = exerciseFacts(exercise);
  const credit =
    exercise.source === 'exercisedb'
      ? 'AscendAPI'
      : exercise.source === 'wger'
        ? `CC BY-SA${exercise.licenseAuthor ? ` · ${exercise.licenseAuthor}` : ''}`
        : '';
  return (
    <ScrollView style={styles.preview} contentContainerStyle={styles.previewContent} keyboardShouldPersistTaps="handled">
      <View style={styles.previewHead}>
        <Text style={styles.previewTitle}>{exerciseTitle(exercise.name)}</Text>
        <TextAction label="Close" tone="accent" onPress={onClose} />
      </View>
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
      {onToggleFavourite || onToggleHide ? (
        <View style={styles.previewActions}>
          {onToggleFavourite ? (
            <TrainButton
              label={favourite ? 'Unfavourite' : 'Favourite'}
              tone="ghost"
              compact
              onPress={onToggleFavourite}
            />
          ) : null}
          {onToggleHide ? (
            <TrainButton label={hidden ? 'Unhide' : 'Hide'} tone="ghost" compact onPress={onToggleHide} />
          ) : null}
        </View>
      ) : null}
      {editable ? <TrainButton label={actionLabel} fill onPress={onAdd} /> : null}
    </ScrollView>
  );
}

function CardChip({
  label,
  onPress,
  active = false,
  tone = 'muted',
  grow = false,
}: {
  label: string;
  onPress: () => void;
  active?: boolean;
  tone?: 'muted' | 'accent';
  grow?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        grow && styles.chipGrow,
        tone === 'accent' && styles.chipAccent,
        active && styles.chipActive,
        pressed && styles.chipPressed,
      ]}>
      <Text style={[styles.chipLabel, tone === 'accent' && styles.chipLabelAccent, active && styles.chipLabelActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function LabeledSlot({
  label,
  value,
  onChangeText,
  editable,
  keyboard,
  width,
  fill = false,
  faded = false,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  editable: boolean;
  keyboard?: 'number-pad' | 'decimal-pad' | 'default';
  width?: number;
  fill?: boolean;
  faded?: boolean;
}) {
  return (
    <View style={[styles.slot, fill ? styles.slotFill : { width }, faded && styles.slotFaded]}>
      <Text style={styles.slotLabel}>{label}</Text>
      <TextInput
        editable={editable}
        keyboardType={keyboard}
        value={value}
        onChangeText={onChangeText}
        style={[styles.slotInput, fill && styles.slotInputFill]}
      />
    </View>
  );
}

const REORDER_STEP_PX = 60;
const DRAG_HOLD_MS = 160;

function GripMark({ color }: { color?: string | null }) {
  const line = [styles.gripLine, color ? { backgroundColor: color } : null];
  return (
    <View style={styles.gripMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={line} />
      <View style={line} />
      <View style={line} />
    </View>
  );
}

function SelectedExercise({
  exercise,
  part,
  pairing,
  swapping,
  isSource,
  highlighted,
  open,
  onToggle,
  editable,
  canPair,
  canMoveUp,
  canMoveDown,
  rowRef,
  onRemove,
  onMoveUp,
  onMoveDown,
  onSwap,
  onCancelSwap,
  onSuperset,
  onCancelPair,
  onPair,
  onUnlink,
  onDetails,
  detailsReady,
  onUnit,
  onSets,
  onReps,
  onDistance,
  onRest,
  onEffort,
  onPersonalNote,
}: {
  exercise: BuiltExercise;
  part: number | null;
  pairing: boolean;
  swapping: boolean;
  isSource: boolean;
  highlighted: boolean;
  open: boolean;
  onToggle: () => void;
  editable: boolean;
  canPair: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  rowRef: (node: View | null) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSwap: () => void;
  onCancelSwap: () => void;
  onSuperset: () => void;
  onCancelPair: () => void;
  onPair: () => void;
  onUnlink: () => void;
  onDetails: () => void;
  detailsReady: boolean;
  onUnit: (value: TargetUnit, applyToLibrary: boolean) => void;
  onSets: (value: string) => void;
  onReps: (value: string) => void;
  onDistance: (value: string) => void;
  onRest: (value: string) => void;
  onEffort: (value: EffortLevel | null) => void;
  onPersonalNote?: (value: string) => void;
}) {
  const guideKind = exerciseGuideKind(exercise.category);
  const guideOptions = guideOptionsFor(guideKind);
  const [unitOpen, setUnitOpen] = useState(false);
  const [unitScope, setUnitScope] = useState<'workout' | 'library'>('workout');
  const [effortOpen, setEffortOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const effortLabel = guideOptions.find((option) => option.level === exercise.targetEffort)?.label ?? null;
  const categoryColor = exercise.category ? REMIX_CATEGORY_COLOR[exercise.category] : null;
  const summary = [targetText(exercise), effortLabel].filter(Boolean).join(' · ');

  useEffect(() => {
    if (open) return;
    setUnitOpen(false);
    setUnitScope('workout');
    setEffortOpen(false);
    setMenuOpen(false);
    setNoteOpen(false);
  }, [open]);

  useEffect(() => {
    if (!unitOpen) setUnitScope('workout');
  }, [unitOpen]);
  const setsFaded = fadeSets(exercise.targetUnit, exercise.targetSets);
  const amountKeyboard =
    exercise.targetUnit === 'reps'
      ? 'default'
      : exercise.targetUnit === 'km'
        ? 'decimal-pad'
        : 'number-pad';
  const [dragging, setDragging] = useState(false);
  const translateY = useRef(new Animated.Value(0)).current;
  const drag = useRef({
    active: false,
    origin: 0,
    timer: null as ReturnType<typeof setTimeout> | null,
  });
  const moveRef = useRef({ canMoveUp, canMoveDown, onMoveUp, onMoveDown });
  moveRef.current = { canMoveUp, canMoveDown, onMoveUp, onMoveDown };

  const clearDragTimer = () => {
    if (drag.current.timer) {
      clearTimeout(drag.current.timer);
      drag.current.timer = null;
    }
  };

  const beginDrag = () => {
    if (drag.current.active) return;
    clearDragTimer();
    drag.current.active = true;
    drag.current.origin = 0;
    setDragging(true);
  };

  const endDrag = () => {
    clearDragTimer();
    const wasActive = drag.current.active;
    drag.current.active = false;
    drag.current.origin = 0;
    setDragging(false);
    if (!wasActive) {
      translateY.setValue(0);
      return;
    }
    Animated.spring(translateY, {
      toValue: 0,
      useNativeDriver: true,
      friction: 8,
      tension: 120,
    }).start();
  };

  useEffect(() => () => clearDragTimer(), []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => !drag.current.active,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => {
          clearDragTimer();
          translateY.stopAnimation();
          translateY.setValue(0);
          // Mouse/desktop: grab immediately so the card moves instead of selecting text.
          if (Platform.OS === 'web') {
            beginDrag();
            return;
          }
          drag.current.timer = setTimeout(beginDrag, DRAG_HOLD_MS);
        },
        onPanResponderMove: (_event: GestureResponderEvent, gesture: PanResponderGestureState) => {
          if (!drag.current.active) {
            if (Math.abs(gesture.dy) > 8 || Math.abs(gesture.dx) > 8) clearDragTimer();
            return;
          }
          let visual = gesture.dy - drag.current.origin;
          while (visual >= REORDER_STEP_PX && moveRef.current.canMoveDown) {
            moveRef.current.onMoveDown();
            drag.current.origin += REORDER_STEP_PX;
            visual -= REORDER_STEP_PX;
          }
          while (visual <= -REORDER_STEP_PX && moveRef.current.canMoveUp) {
            moveRef.current.onMoveUp();
            drag.current.origin -= REORDER_STEP_PX;
            visual += REORDER_STEP_PX;
          }
          translateY.setValue(visual);
        },
        onPanResponderRelease: endDrag,
        onPanResponderTerminate: endDrag,
      }),
    [translateY],
  );

  const pickAction =
    swapping && isSource ? (
      <CardChip label="Cancel" onPress={onCancelSwap} />
    ) : pairing && isSource ? (
      <CardChip label="Cancel" onPress={onCancelPair} />
    ) : pairing && !swapping && editable ? (
      <CardChip label="Pair" tone="accent" onPress={onPair} />
    ) : null;

  const menuActions = [
    detailsReady ? { key: 'details', label: 'Details', tone: 'muted' as const, onPress: onDetails } : null,
    editable && !swapping && !pairing ? { key: 'swap', label: 'Swap', tone: 'accent' as const, onPress: onSwap } : null,
    editable && canPair && !swapping && !pairing
      ? { key: 'superset', label: 'Superset', tone: 'accent' as const, onPress: onSuperset }
      : null,
    editable && canPair && exercise.supersetId && !pairing && !swapping
      ? { key: 'unlink', label: 'Unlink', tone: 'muted' as const, onPress: onUnlink }
      : null,
    onPersonalNote && !exercise.personalNote && !noteOpen
      ? { key: 'note', label: 'Add note', tone: 'muted' as const, onPress: () => setNoteOpen(true) }
      : null,
  ].filter((action): action is NonNullable<typeof action> => action !== null);

  const webNoSelect =
    Platform.OS === 'web' ? ({ userSelect: 'none', WebkitUserSelect: 'none' } as Record<string, string>) : null;
  const webGrab =
    Platform.OS === 'web' ? ({ cursor: dragging ? 'grabbing' : 'grab' } as Record<string, string>) : null;

  return (
    <Animated.View
      ref={rowRef}
      style={[
        styles.selectedRow,
        isSource && styles.selectedRowActive,
        highlighted && styles.selectedRowProblem,
        dragging && styles.selectedRowDragging,
        webNoSelect,
        {
          transform: [{ translateY }],
          zIndex: dragging ? 30 : 0,
        },
      ]}>
      {editable ? (
        <View
          {...panResponder.panHandlers}
          {...(Platform.OS === 'web'
            ? {
                onMouseDown: (event: { preventDefault?: () => void }) => {
                  event.preventDefault?.();
                },
              }
            : null)}
          style={[
            styles.dragRail,
            categoryColor ? { backgroundColor: `${categoryColor}22`, borderRightColor: `${categoryColor}55` } : null,
            dragging && styles.dragRailActive,
            webNoSelect,
            webGrab,
          ]}
          accessibilityRole="adjustable"
          accessibilityLabel={`Reorder ${exerciseTitle(exercise.name)}`}
          accessibilityHint={
            Platform.OS === 'web' ? 'Drag up or down to reorder' : 'Press and hold, then drag up or down'
          }>
          <View style={[styles.dragHit, webNoSelect]}>
            <GripMark color={categoryColor} />
          </View>
        </View>
      ) : categoryColor ? (
        <View style={[styles.categoryStripe, { backgroundColor: categoryColor }]} />
      ) : null}
      <View style={styles.selectedBody} pointerEvents={dragging ? 'none' : 'auto'}>
        <View style={styles.selectedHeader}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={`${exerciseTitle(exercise.name)}${exercise.category ? `, ${exercise.category}` : ''}, ${summary}`}
            onPress={onToggle}
            style={({ pressed }) => [styles.headerMain, pressed && styles.pressed]}>
            <View style={styles.headerText}>
              <Text style={styles.selectedTitle} numberOfLines={open ? 2 : 1}>
                {exerciseTitle(exercise.name)}
                {part ? <Text style={styles.part}>{`  Part ${part}`}</Text> : null}
              </Text>
              {!open ? (
                <Text style={styles.summary} numberOfLines={1}>
                  {summary}
                </Text>
              ) : null}
            </View>
            <Text style={styles.chevron}>{open ? '▴' : '▾'}</Text>
          </Pressable>
          <View style={styles.selectedTools}>
            {pickAction}
            {open && menuActions.length > 0 ? (
              <IconButton
                label={`More for ${exerciseTitle(exercise.name)}`}
                glyph="⋯"
                tone="info"
                compact
                onPress={() => setMenuOpen((value) => !value)}
              />
            ) : null}
            {editable ? (
              <IconButton label={`Remove ${exerciseTitle(exercise.name)}`} glyph="×" tone="remove" compact onPress={onRemove} />
            ) : null}
          </View>
        </View>
        {open && menuOpen ? (
          <View style={styles.pickerRow}>
            {menuActions.map((action) => (
              <CardChip
                key={action.key}
                label={action.label}
                tone={action.tone === 'accent' ? 'accent' : 'muted'}
                grow
                onPress={() => {
                  setMenuOpen(false);
                  action.onPress();
                }}
              />
            ))}
          </View>
        ) : null}
        {open ? (
          <>
            <View style={styles.targets}>
              <LabeledSlot
                label="Sets"
                editable={editable}
                keyboard="number-pad"
                value={exercise.targetSets}
                onChangeText={onSets}
                width={84}
                faded={setsFaded}
              />
              <Text style={[styles.times, setsFaded && styles.slotFaded]}>×</Text>
              <View style={[styles.slot, styles.slotFill, styles.amountSlot]}>
                <TextInput
                  editable={editable}
                  keyboardType={amountKeyboard}
                  value={exercise.targetReps ?? ''}
                  onChangeText={(value) => {
                    if (exercise.targetUnit === 'reps') {
                      onReps(value);
                      return;
                    }
                    if (exercise.targetUnit === 'km') {
                      onReps(value.replace(/[^\d.]/g, ''));
                      return;
                    }
                    onReps(value.replace(/[^\d]/g, ''));
                  }}
                  style={[styles.slotInput, styles.slotInputFill]}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Unit ${targetUnitLabel(exercise.targetUnit)}`}
                  accessibilityState={{ expanded: unitOpen }}
                  disabled={!editable}
                  onPress={() => {
                    setEffortOpen(false);
                    setUnitOpen((value) => !value);
                  }}
                  hitSlop={6}
                  style={({ pressed }) => [styles.unitButton, pressed && editable && styles.pressed]}>
                  <Text style={styles.unitLabel}>
                    {targetUnitLabel(exercise.targetUnit)}
                    {editable ? ' ▾' : ''}
                  </Text>
                </Pressable>
              </View>
              {exercise.targetUnit === 'min' ? (
                <LabeledSlot
                  label="km"
                  editable={editable}
                  keyboard="decimal-pad"
                  value={exercise.distanceRaw}
                  onChangeText={(value) => onDistance(value.replace(/[^\d.]/g, ''))}
                  width={84}
                />
              ) : null}
              {exercise.targetUnit === 'sec' ? (
                <LabeledSlot
                  label="Rest s"
                  editable={editable}
                  keyboard="number-pad"
                  value={exercise.restRaw}
                  onChangeText={(value) => onRest(value.replace(/[^\d]/g, ''))}
                  width={100}
                />
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${guideTitleFor(guideKind)} ${effortLabel ?? 'not set'}`}
                accessibilityState={{ expanded: effortOpen }}
                disabled={!editable}
                onPress={() => {
                  setUnitOpen(false);
                  setEffortOpen((value) => !value);
                }}
                style={({ pressed }) => [
                  styles.slot,
                  styles.effortButton,
                  effortLabel ? styles.effortButtonOn : null,
                  pressed && editable && styles.pressed,
                ]}>
                <Text style={styles.slotLabel}>{guideTitleFor(guideKind)}</Text>
                <Text style={[styles.effortValue, !effortLabel && styles.effortValueEmpty]}>
                  {effortLabel ?? '—'}
                  {editable ? ' ▾' : ''}
                </Text>
              </Pressable>
            </View>
            {unitOpen && editable ? (
              <>
                <View style={styles.pickerRow}>
                  {TARGET_UNITS.map((unit) => (
                    <CardChip
                      grow
                      key={unit}
                      label={targetUnitLabel(unit)}
                      active={unit === exercise.targetUnit}
                      onPress={() => {
                        const applyToLibrary = unitScope === 'library';
                        if (unit !== exercise.targetUnit) onUnit(unit, applyToLibrary);
                        else if (applyToLibrary) onUnit(unit, true);
                        setUnitOpen(false);
                        setUnitScope('workout');
                      }}
                    />
                  ))}
                </View>
                <View style={styles.pickerRow}>
                  <CardChip
                    grow
                    label="Workout"
                    tone="accent"
                    active={unitScope === 'workout'}
                    onPress={() => setUnitScope('workout')}
                  />
                  <CardChip
                    grow
                    label="Library"
                    tone="accent"
                    active={unitScope === 'library'}
                    onPress={() => setUnitScope('library')}
                  />
                </View>
              </>
            ) : null}
            {effortOpen && editable ? (
              <View style={styles.pickerRow}>
                {guideOptions.map((option) => (
                  <CardChip
                    grow
                    key={option.level}
                    label={option.label}
                    active={exercise.targetEffort === option.level}
                    onPress={() => {
                      onEffort(exercise.targetEffort === option.level ? null : option.level);
                      setEffortOpen(false);
                    }}
                  />
                ))}
              </View>
            ) : null}
          </>
        ) : null}
        {exercise.personalNote || (open && noteOpen && onPersonalNote) ? (
          <NoteLine
            label="Mine"
            value={exercise.personalNote}
            editable={Boolean(onPersonalNote) && open}
            maxLength={280}
            onSave={(bodyText) => onPersonalNote?.(bodyText)}
          />
        ) : null}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  backdropDesktop: { justifyContent: 'center' },
  card: {
    backgroundColor: colors.bgElevated,
    borderColor: colors.border,
    borderWidth: 1,
    overflow: 'hidden',
  },
  cardDesktop: { borderRadius: radius.lg },
  cardMobile: {
    width: '100%',
    height: '94%',
    alignSelf: 'stretch',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  column: { flex: 1, minWidth: 0, minHeight: 0, gap: 10 },
  columnCompact: { gap: 6 },
  columnModal: { paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.md, maxWidth: '100%' },
  split: { flex: 1, flexDirection: 'row', minHeight: 0, gap: 20 },
  stack: { flex: 1, minWidth: 0, minHeight: 0, gap: 6 },
  pane: { flex: 1, minWidth: 0, minHeight: 0, gap: 10 },
  paneStacked: { flexGrow: 0, flexShrink: 1, gap: 10 },
  paneLeft: { borderRightWidth: 1, borderRightColor: colors.border, paddingRight: 16 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  headCompact: { minHeight: 28 },
  title: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '700' },
  titleCompact: { fontSize: 16 },
  close: { color: colors.accent, fontWeight: '700', fontSize: 15 },
  summaryStrip: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    lineHeight: 18,
  },
  detailsPanel: { gap: 8, flexShrink: 0 },
  detailsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 32,
  },
  detailsContent: { gap: 10, paddingBottom: 8 },
  globalTags: { gap: 8 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  filters: { zIndex: 20 },
  section: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  formatRow: { flexDirection: 'row', gap: 10 },
  formatCell: { flex: 1, gap: 6 },
  count: { color: colors.textDim, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  selectedBlock: { gap: 8, flexShrink: 1 },
  selectedBlockSplit: { flex: 1, minHeight: 0, flexShrink: 1 },
  selectedScroll: { maxHeight: 280 },
  selectedScrollSplit: { flex: 1 },
  selectedContent: { gap: 6 },
  selectedRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    minWidth: 0,
    maxWidth: '100%',
    overflow: 'hidden',
  },
  selectedRowActive: { borderColor: colors.accent },
  selectedRowDragging: {
    borderColor: colors.accent,
    backgroundColor: colors.bgHover,
    overflow: 'visible',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  categoryStripe: { width: 3 },
  dragRail: {
    width: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  dragRailActive: {
    backgroundColor: colors.accentSoft,
    borderRightColor: colors.accentMuted,
  },
  dragHit: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  gripMark: { gap: 3, alignItems: 'center', justifyContent: 'center' },
  gripLine: {
    width: 10,
    height: 2,
    borderRadius: 999,
    backgroundColor: colors.textDim,
  },
  selectedBody: {
    flex: 1,
    minWidth: 0,
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  selectedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerMain: { flex: 1, minWidth: 0, minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerText: { flex: 1, minWidth: 0, gap: 1 },
  chevron: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  chip: {
    minHeight: 40,
    minWidth: 56,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bgHover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipGrow: { flexGrow: 1, flexBasis: 0 },
  chipAccent: { borderColor: colors.accentMuted, backgroundColor: colors.accentSoft },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipPressed: { opacity: 0.7, transform: [{ scale: 0.97 }] },
  chipLabel: { color: colors.textMuted, fontSize: 14, fontWeight: '700' },
  chipLabelAccent: { color: colors.accent },
  chipLabelActive: { color: colors.text },
  selectedTitle: {
    minWidth: 0,
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  summary: { color: colors.textMuted, fontSize: 13, lineHeight: 17, fontVariant: ['tabular-nums'] },
  selectedTools: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  superset: {
    gap: 6,
    borderWidth: 1,
    borderColor: colors.accentMuted,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: 8,
  },
  supersetLabel: { color: colors.accent, fontSize: 11, fontWeight: '800', paddingHorizontal: 2 },
  targets: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0 },
  effortButton: { flexShrink: 0, backgroundColor: colors.bgHover },
  effortButtonOn: { borderColor: colors.accentMuted },
  effortValue: { color: colors.text, fontSize: 14, fontWeight: '700' },
  effortValueEmpty: { color: colors.textDim },
  times: { color: colors.textDim, fontSize: 14, fontWeight: '700' },
  slot: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
  },
  amountSlot: { minWidth: 112, flexBasis: 112 },
  slotFaded: { opacity: 0.4 },
  slotFill: { flex: 1, minWidth: 88, flexBasis: 88 },
  slotLabel: { color: colors.textDim, fontSize: 12, fontWeight: '700', flexShrink: 0 },
  slotInput: {
    flex: 1,
    minWidth: 0,
    height: 38,
    paddingVertical: 0,
    paddingHorizontal: 0,
    color: colors.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  slotInputFill: { textAlign: 'left', minWidth: 40 },
  unitButton: {
    flexShrink: 0,
    minHeight: 30,
    paddingHorizontal: 10,
    justifyContent: 'center',
    borderRadius: radius.sm,
    backgroundColor: colors.bgHover,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: -6,
  },
  unitLabel: { color: colors.textMuted, fontSize: 13, fontWeight: '700' },
  part: { color: colors.textDim, fontSize: 12, fontWeight: '700' },
  listWrap: { flex: 1, minHeight: 180 },
  listWrapSplit: { gap: 10 },
  previewDock: { flex: 1, minHeight: 0, borderBottomWidth: 1, borderBottomColor: colors.border },
  list: { flex: 1 },
  listContent: { paddingBottom: 8 },
  libraryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bgCard,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 8,
    marginBottom: 8,
  },
  libraryCopy: { flex: 1, minWidth: 0, gap: 2, justifyContent: 'center', paddingVertical: 4 },
  libraryTaken: { opacity: 0.45 },
  takenName: { color: colors.textDim },
  exerciseName: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  meta: { color: colors.textMuted, fontSize: 13 },
  empty: { color: colors.textMuted, fontSize: 15, paddingVertical: 16 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerViewer: { justifyContent: 'flex-end' },
  footerActions: { flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8, minWidth: 160 },
  selectedRowProblem: { borderColor: colors.danger },
  icon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCompact: { width: 38, height: 38 },
  iconAdd: { backgroundColor: colors.accentSoft },
  iconInfo: { backgroundColor: colors.bgHover },
  iconRemove: { backgroundColor: colors.dangerBg },
  iconGlyph: { color: colors.textMuted, fontSize: 18, fontWeight: '700', lineHeight: 20 },
  iconGlyphAdd: { color: colors.accent },
  iconGlyphRemove: { color: colors.danger },
  pressed: { opacity: 0.82 },
  preview: { flex: 1 },
  previewContent: { gap: space.md, paddingBottom: space.md },
  previewHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  previewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  previewTitle: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '700' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  credit: { color: colors.textDim, fontSize: 12 },
});
