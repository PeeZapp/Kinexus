-- Interval exercises: one rep = target_duration_sec on + target_rest_sec off.
-- Null rest means "same as active" for older rows.

alter table public.workout_exercises
  add column if not exists target_rest_sec integer null;

alter table public.workout_exercises
  drop constraint if exists workout_exercises_target_rest_sec_check;

alter table public.workout_exercises
  add constraint workout_exercises_target_rest_sec_check
    check (target_rest_sec is null or (target_rest_sec >= 0 and target_rest_sec <= 3600));
