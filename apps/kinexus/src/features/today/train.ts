import {
  DAYS,
  displayFocusLabel,
  mondayWeekStart,
  type Day,
  type TrainingPlanDayStatus,
} from '@kinexus/domain';

import { listTrainingPlansByWeek } from '@/src/features/train/api';
import { supabase } from '@/src/lib/supabase';

export type DayTrainSession = {
  dayId: string;
  planId: string;
  /** Left column — time, status, or "Session". */
  label: string;
  name: string;
  workoutId: string | null;
  status: TrainingPlanDayStatus;
  scheduledTime: string | null;
  durationMin: number | null;
  owned: boolean;
};

function dayName(iso: string): Day {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  const index = date.getDay();
  return DAYS[index === 0 ? 6 : index - 1] ?? 'monday';
}

function sessionLabel(input: {
  status: TrainingPlanDayStatus;
  scheduledTime: string | null;
}): string {
  if (input.status === 'done') return 'Done';
  if (input.status === 'skipped') return 'Skipped';
  const time = input.scheduledTime?.slice(0, 5);
  return time || 'Session';
}

function sessionName(input: {
  workoutName: string | null;
  focus: string[];
}): string {
  if (input.workoutName?.trim()) return input.workoutName.trim();
  if (input.focus.length > 0) {
    return input.focus.map((item) => displayFocusLabel(item)).join(' · ');
  }
  return 'Workout';
}

async function workoutNamesById(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0 || !supabase) return new Map();
  const { data, error } = await supabase.from('workouts').select('id, name').in('id', unique);
  if (error) throw error;
  return new Map((data ?? []).map((row) => [row.id, row.name?.trim() || 'Workout'] as const));
}

/** Planned train sessions for a calendar day (mirrors loadDayMenu). */
export async function loadDayTrain(
  householdId: string,
  userId: string,
  date: string,
): Promise<DayTrainSession[]> {
  if (!supabase) return [];
  const weekStart = mondayWeekStart(new Date(`${date}T12:00:00`));
  const day = dayName(date);
  const plans = await listTrainingPlansByWeek(householdId, weekStart, userId);

  const slots = plans.flatMap((plan) =>
    plan.days
      .filter((row) => row.day === day && !row.restDay && (row.workoutId || row.focus.length > 0))
      .map((row) => ({ plan, row })),
  );
  if (slots.length === 0) return [];

  const names = await workoutNamesById(
    slots.map(({ row }) => row.workoutId).filter((id): id is string => Boolean(id)),
  );

  const ownedFirst = [...slots].sort((a, b) => {
    const aOwned = a.plan.ownerId === userId ? 0 : 1;
    const bOwned = b.plan.ownerId === userId ? 0 : 1;
    if (aOwned !== bOwned) return aOwned - bOwned;
    return a.row.position - b.row.position;
  });

  return ownedFirst.map(({ plan, row }) => ({
    dayId: row.id,
    planId: plan.id,
    label: sessionLabel({ status: row.status, scheduledTime: row.scheduledTime }),
    name: sessionName({
      workoutName: row.workoutId ? names.get(row.workoutId) ?? null : null,
      focus: row.focus,
    }),
    workoutId: row.workoutId,
    status: row.status,
    scheduledTime: row.scheduledTime,
    durationMin: row.durationMin,
    owned: plan.ownerId === userId,
  }));
}
