import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type {
  BodyMetricsInput,
  FoodLogDraft,
  NutritionBodyMetrics,
  NutritionGoals,
  NutritionSharePrefs,
} from '@kinexus/domain';
import {
  ageYearsFromBirthday,
  buildDayEnergySnapshot,
  dayMacroProgress,
  sumFoodLogMacros,
  weekEnergyRollup,
} from '@kinexus/domain';

import { linkedPersonForUser } from '@/src/features/meals/picker-access';
import { shiftIsoDate } from '@/src/features/nutrition/dates';
import {
  createFoodLogEntry,
  deleteFoodLogEntry,
  ensureNutritionSharePrefs,
  listFoodLogEntries,
  listFoodLogEntriesRange,
  loadCaloriesBurnedRange,
  loadDailySteps,
  loadDailyStepsRange,
  loadDayCaloriesBurned,
  loadMoodRange,
  loadNutritionBodyMetrics,
  loadNutritionGoals,
  loadSleepRange,
  saveDailyMood,
  saveDailySleep,
  saveDailySteps,
  saveNutritionBodyMetrics,
  saveNutritionGoals,
  saveNutritionSharePrefs,
  updateFoodLogEntry,
} from '@/src/features/nutrition/api';
import { useAuth } from '@/src/lib/auth';
import { useHousehold } from '@/src/lib/household';

export function foodLogKey(householdId: string, personId: string, loggedOn: string) {
  return ['nutrition', 'log', householdId, personId, loggedOn] as const;
}

export function nutritionGoalsKey(householdId: string, personId: string | null) {
  return ['nutrition', 'goals', householdId, personId] as const;
}

export function burnedKey(householdId: string, userId: string, loggedOn: string) {
  return ['nutrition', 'burned', householdId, userId, loggedOn] as const;
}

/** After a train session finishes / imports — refresh nutrition burn + Today HUD. */
export async function invalidateTrainBurnQueries(
  queryClient: QueryClient,
  input: { householdId: string; userId: string },
) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['nutrition', 'burned', input.householdId, input.userId] }),
    queryClient.invalidateQueries({ queryKey: ['nutrition', 'week', input.householdId] }),
    queryClient.invalidateQueries({ queryKey: ['today-nutrition', input.householdId] }),
  ]);
}

export function stepsKey(householdId: string, personId: string, loggedOn: string) {
  return ['nutrition', 'steps', householdId, personId, loggedOn] as const;
}

export function bodyMetricsKey(householdId: string, personId: string) {
  return ['nutrition', 'body', householdId, personId] as const;
}

export function sharePrefsKey(householdId: string, personId: string) {
  return ['nutrition', 'share', householdId, personId] as const;
}

export function weekKey(householdId: string, personId: string, endDay: string) {
  return ['nutrition', 'week', householdId, personId, endDay] as const;
}

export function useNutritionPerson() {
  const { user } = useAuth();
  const { people } = useHousehold();
  return linkedPersonForUser(people, user?.id);
}

export function useFoodLog(loggedOn: string) {
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;

  return useQuery({
    queryKey:
      householdId && personId
        ? foodLogKey(householdId, personId, loggedOn)
        : ['nutrition', 'log', 'none'],
    enabled: Boolean(householdId && personId),
    queryFn: () =>
      listFoodLogEntries({
        householdId: householdId!,
        personId: personId!,
        loggedOn,
      }),
  });
}

export function useNutritionGoals() {
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id ?? null;

  return useQuery({
    queryKey: householdId ? nutritionGoalsKey(householdId, personId) : ['nutrition', 'goals', 'none'],
    enabled: Boolean(householdId),
    queryFn: () =>
      loadNutritionGoals({
        householdId: householdId!,
        personId,
      }),
  });
}

export function useDayBurned(loggedOn: string) {
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const householdId = activeHousehold?.id;
  const userId = user?.id;

  return useQuery({
    queryKey:
      householdId && userId ? burnedKey(householdId, userId, loggedOn) : ['nutrition', 'burned', 'none'],
    enabled: Boolean(householdId && userId),
    queryFn: () =>
      loadDayCaloriesBurned({
        householdId: householdId!,
        userId: userId!,
        loggedOn,
      }),
  });
}

export function useDailySteps(loggedOn: string) {
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;

  return useQuery({
    queryKey:
      householdId && personId
        ? stepsKey(householdId, personId, loggedOn)
        : ['nutrition', 'steps', 'none'],
    enabled: Boolean(householdId && personId),
    queryFn: () =>
      loadDailySteps({
        householdId: householdId!,
        personId: personId!,
        loggedOn,
      }),
  });
}

export function useBodyMetrics() {
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;

  return useQuery({
    queryKey:
      householdId && personId
        ? bodyMetricsKey(householdId, personId)
        : ['nutrition', 'body', 'none'],
    enabled: Boolean(householdId && personId),
    queryFn: () =>
      loadNutritionBodyMetrics({
        householdId: householdId!,
        personId: personId!,
        isOwner: true,
      }),
  });
}

export function useSharePrefs() {
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;
  const userId = user?.id;

  return useQuery({
    queryKey:
      householdId && personId
        ? sharePrefsKey(householdId, personId)
        : ['nutrition', 'share', 'none'],
    enabled: Boolean(householdId && personId && userId),
    queryFn: () =>
      ensureNutritionSharePrefs({
        householdId: householdId!,
        personId: personId!,
        userId: userId!,
      }),
  });
}

export function useBodyMetricsInput(): BodyMetricsInput | null {
  const person = useNutritionPerson();
  const metrics = useBodyMetrics();
  if (!metrics.data) return null;
  return {
    weightKg: metrics.data.weightKg,
    heightCm: metrics.data.heightCm,
    sex: metrics.data.sex,
    activity: metrics.data.activity,
    ageYears: ageYearsFromBirthday(person?.birthday ?? null),
  };
}

export function useDayProgress(loggedOn: string) {
  const log = useFoodLog(loggedOn);
  const goals = useNutritionGoals();
  const burned = useDayBurned(loggedOn);
  const steps = useDailySteps(loggedOn);
  const metrics = useBodyMetrics();
  const fallbackGoals: NutritionGoals = { calories: 2000, protein: 120, carbs: 250, fat: 65 };
  const progress = dayMacroProgress({
    entries: log.data ?? [],
    goals: goals.data ?? fallbackGoals,
    burnedCalories: burned.data ?? 0,
  });
  const energy = buildDayEnergySnapshot({
    loggedOn,
    consumed: progress.totals.calories,
    trainBurned: burned.data ?? 0,
    steps: steps.data ?? 0,
    weightKg: metrics.data?.weightKg,
    goal: progress.goals.calories,
  });
  return { log, goals, burned, steps, metrics, progress, energy };
}

export function useWeekProgress(endDay: string) {
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const goals = useNutritionGoals();
  const metrics = useBodyMetrics();
  const householdId = activeHousehold?.id;
  const personId = person?.id;
  const userId = user?.id;
  const from = shiftIsoDate(endDay, -6);

  const weekQuery = useQuery({
    queryKey:
      householdId && personId && userId
        ? weekKey(householdId, personId, endDay)
        : ['nutrition', 'week', 'none'],
    enabled: Boolean(householdId && personId && userId),
    queryFn: async () => {
      const [entries, burnedByDay, stepsByDay] = await Promise.all([
        listFoodLogEntriesRange({
          householdId: householdId!,
          personId: personId!,
          from,
          to: endDay,
        }),
        loadCaloriesBurnedRange({
          householdId: householdId!,
          userId: userId!,
          from,
          to: endDay,
        }),
        loadDailyStepsRange({
          householdId: householdId!,
          personId: personId!,
          from,
          to: endDay,
        }),
      ]);
      return { entries, burnedByDay, stepsByDay };
    },
  });

  const fallbackGoals: NutritionGoals = { calories: 2000, protein: 120, carbs: 250, fat: 65 };
  const goal = goals.data?.calories ?? fallbackGoals.calories;
  const days = Array.from({ length: 7 }, (_, index) => {
    const loggedOn = shiftIsoDate(from, index);
    const dayEntries = (weekQuery.data?.entries ?? []).filter((entry) => entry.loggedOn === loggedOn);
    const consumed = sumFoodLogMacros(dayEntries).calories;
    return buildDayEnergySnapshot({
      loggedOn,
      consumed,
      trainBurned: weekQuery.data?.burnedByDay[loggedOn] ?? 0,
      steps: weekQuery.data?.stepsByDay[loggedOn] ?? 0,
      weightKg: metrics.data?.weightKg,
      goal,
    });
  });
  const rollup = weekEnergyRollup(days);
  return { ...weekQuery, from, rollup, goals };
}

export function useFoodLogMutations(loggedOn: string) {
  const queryClient = useQueryClient();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;

  const invalidate = async () => {
    if (!householdId || !personId) return;
    await queryClient.invalidateQueries({ queryKey: foodLogKey(householdId, personId, loggedOn) });
    await queryClient.invalidateQueries({ queryKey: ['nutrition', 'week', householdId, personId] });
  };

  const create = useMutation({
    mutationFn: async (draft: FoodLogDraft) => {
      if (!householdId || !personId) throw new Error('Link a household person to log food.');
      return createFoodLogEntry({ householdId, personId, loggedOn, draft });
    },
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: async (input: { id: string; draft: Partial<FoodLogDraft> & { name?: string } }) =>
      updateFoodLogEntry(input),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => deleteFoodLogEntry(id),
    onSuccess: invalidate,
  });

  return { create, update, remove };
}

export function useSaveGoals() {
  const queryClient = useQueryClient();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id ?? null;

  return useMutation({
    mutationFn: async (input: { goals: NutritionGoals; preset: string | null }) => {
      if (!householdId) throw new Error('No household');
      await saveNutritionGoals({
        householdId,
        personId,
        goals: input.goals,
        preset: input.preset,
      });
    },
    onSuccess: async () => {
      if (!householdId) return;
      await queryClient.invalidateQueries({ queryKey: nutritionGoalsKey(householdId, personId) });
      await queryClient.invalidateQueries({ queryKey: ['meals', 'goals', householdId] });
    },
  });
}

export function useSaveSteps(loggedOn: string) {
  const queryClient = useQueryClient();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;

  return useMutation({
    mutationFn: async (steps: number) => {
      if (!householdId || !personId) throw new Error('Link a household person first.');
      return saveDailySteps({ householdId, personId, loggedOn, steps });
    },
    onSuccess: async () => {
      if (!householdId || !personId) return;
      await queryClient.invalidateQueries({ queryKey: stepsKey(householdId, personId, loggedOn) });
      await queryClient.invalidateQueries({ queryKey: ['nutrition', 'week', householdId, personId] });
    },
  });
}

export function useSaveBodyMetrics() {
  const queryClient = useQueryClient();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;

  return useMutation({
    mutationFn: async (metrics: NutritionBodyMetrics) => {
      if (!householdId || !personId) throw new Error('Link a household person first.');
      return saveNutritionBodyMetrics({ householdId, personId, metrics });
    },
    onSuccess: async () => {
      if (!householdId || !personId) return;
      await queryClient.invalidateQueries({ queryKey: bodyMetricsKey(householdId, personId) });
    },
  });
}

export function useSaveSharePrefs() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;
  const userId = user?.id;

  return useMutation({
    mutationFn: async (prefs: NutritionSharePrefs) => {
      if (!householdId || !personId || !userId) throw new Error('Link a household person first.');
      return saveNutritionSharePrefs({ householdId, personId, userId, prefs });
    },
    onSuccess: async () => {
      if (!householdId || !personId) return;
      await queryClient.invalidateQueries({ queryKey: sharePrefsKey(householdId, personId) });
    },
  });
}

// ---------------------------------------------------------------------------
// Wellbeing: sleep + mood (7-day window ending on `endDay`)
// ---------------------------------------------------------------------------

export function wellbeingKey(householdId: string, personId: string, endDay: string) {
  return ['nutrition', 'wellbeing', householdId, personId, endDay] as const;
}

export function useWellbeingWeek(endDay: string) {
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;
  const from = shiftIsoDate(endDay, -6);

  const query = useQuery({
    queryKey:
      householdId && personId
        ? wellbeingKey(householdId, personId, endDay)
        : ['nutrition', 'wellbeing', 'none'],
    enabled: Boolean(householdId && personId),
    queryFn: async () => {
      const range = { householdId: householdId!, personId: personId!, from, to: endDay };
      const [sleepByDay, moodByDay] = await Promise.all([loadSleepRange(range), loadMoodRange(range)]);
      return { sleepByDay, moodByDay };
    },
  });

  const days = Array.from({ length: 7 }, (_, index) => shiftIsoDate(from, index));
  return {
    ...query,
    from,
    days,
    sleepByDay: query.data?.sleepByDay ?? {},
    moodByDay: query.data?.moodByDay ?? {},
  };
}

function useInvalidateWellbeing() {
  const queryClient = useQueryClient();
  const { activeHousehold } = useHousehold();
  const person = useNutritionPerson();
  const householdId = activeHousehold?.id;
  const personId = person?.id;
  return {
    householdId,
    personId,
    invalidate: async () => {
      if (!householdId || !personId) return;
      await queryClient.invalidateQueries({ queryKey: ['nutrition', 'wellbeing', householdId, personId] });
    },
  };
}

export function useSaveSleep(loggedOn: string) {
  const { householdId, personId, invalidate } = useInvalidateWellbeing();
  return useMutation({
    mutationFn: async (input: { hours: number; quality: number | null }) => {
      if (!householdId || !personId) throw new Error('Link a household person first.');
      return saveDailySleep({ householdId, personId, loggedOn, ...input });
    },
    onSuccess: invalidate,
  });
}

export function useSaveMood(loggedOn: string) {
  const { householdId, personId, invalidate } = useInvalidateWellbeing();
  return useMutation({
    mutationFn: async (input: { score: number; note: string | null }) => {
      if (!householdId || !personId) throw new Error('Link a household person first.');
      return saveDailyMood({ householdId, personId, loggedOn, ...input });
    },
    onSuccess: invalidate,
  });
}
