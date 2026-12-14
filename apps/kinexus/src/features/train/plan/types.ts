import type { Day } from '@kinexus/domain';

import type { TrainingPlanDayStatus, TrainingPlanWeekRow } from '@/src/features/train/api';

export type PlanDayCardModel = {
  id: string;
  planId: string;
  day: Day;
  restDay: boolean;
  focus: string[];
  /** Optional free-text header; preferred over focus/workout name on cards. */
  title: string | null;
  /** Optional free-form notes under the header. */
  notes: string | null;
  scheduledTime: string | null;
  durationMin: number | null;
  status: TrainingPlanDayStatus;
  workoutId: string | null;
  workoutName: string | null;
  sessionId: string | null;
  exerciseNames: string[];
  muscleGroups: string[];
  /** Shown after calendar add when scheduled_time was null (defaulted to 07:00). */
  usedDefaultTime?: boolean;
};

export type PlanAudienceRow = {
  label: string;
  plan: TrainingPlanWeekRow;
  cards: PlanDayCardModel[];
  /** Non-owned plan visible via family/buddy share. */
  sharedWithMe: boolean;
};
