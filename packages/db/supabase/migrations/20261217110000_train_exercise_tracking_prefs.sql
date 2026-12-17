-- Per-user default tracking unit for an exercise (not global catalog).
-- When building workouts, prefer this over inferTracking; existing workout
-- rows stay as saved.

create table public.train_exercise_tracking_prefs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  target_unit text not null check (target_unit in ('reps', 'sec', 'min', 'km', 'm')),
  updated_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

create index train_exercise_tracking_prefs_user_idx
  on public.train_exercise_tracking_prefs (user_id, updated_at desc);

create index train_exercise_tracking_prefs_exercise_idx
  on public.train_exercise_tracking_prefs (exercise_id);

grant select, insert, update, delete on table public.train_exercise_tracking_prefs to authenticated;

alter table public.train_exercise_tracking_prefs enable row level security;

create policy train_exercise_tracking_prefs_select on public.train_exercise_tracking_prefs
  for select to authenticated
  using (user_id = auth.uid());

create policy train_exercise_tracking_prefs_insert on public.train_exercise_tracking_prefs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.exercises e
      where e.id = exercise_id
        and public.can_view_custom_exercise(e)
    )
  );

create policy train_exercise_tracking_prefs_update on public.train_exercise_tracking_prefs
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.exercises e
      where e.id = exercise_id
        and public.can_view_custom_exercise(e)
    )
  );

create policy train_exercise_tracking_prefs_delete on public.train_exercise_tracking_prefs
  for delete to authenticated
  using (user_id = auth.uid());

notify pgrst, 'reload schema';
