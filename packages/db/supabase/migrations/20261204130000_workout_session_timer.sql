-- Workout timer + For Time (CrossFit-style) sessions.
--
-- workout_sessions:
--   clock_started_at  when the session clock started (null = For Time not yet started;
--                     standard sessions fall back to started_at)
--   paused_at         set while the clock is paused
--   paused_ms         total ms spent paused (excluded from active time)
--   active_sec        measured session length, written on finish (editable)
--   format            copy of the workout format at finish time
--   capped            For Time result hit the time cap before completion
--
-- workouts:
--   format            'standard' | 'for_time'
--   time_cap_sec      optional For Time cap

alter table public.workout_sessions
  add column if not exists clock_started_at timestamptz,
  add column if not exists paused_at timestamptz,
  add column if not exists paused_ms bigint not null default 0,
  add column if not exists active_sec integer,
  add column if not exists format text not null default 'standard',
  add column if not exists capped boolean not null default false;

alter table public.workout_sessions
  drop constraint if exists workout_sessions_paused_ms_check,
  add constraint workout_sessions_paused_ms_check check (paused_ms >= 0),
  drop constraint if exists workout_sessions_active_sec_check,
  add constraint workout_sessions_active_sec_check check (active_sec is null or active_sec between 0 and 86400),
  drop constraint if exists workout_sessions_format_check,
  add constraint workout_sessions_format_check check (format in ('standard', 'for_time'));

alter table public.workouts
  add column if not exists format text not null default 'standard',
  add column if not exists time_cap_sec integer;

alter table public.workouts
  drop constraint if exists workouts_format_check,
  add constraint workouts_format_check check (format in ('standard', 'for_time')),
  drop constraint if exists workouts_time_cap_sec_check,
  add constraint workouts_time_cap_sec_check check (time_cap_sec is null or time_cap_sec between 60 and 14400);

-- Fastest uncapped For Time results per workout.
create index if not exists workout_sessions_for_time_idx
  on public.workout_sessions (user_id, workout_id, active_sec)
  where format = 'for_time' and finished_at is not null;
