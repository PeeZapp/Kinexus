-- Per-user workout favourites (not household): surface first in Workouts;
-- same visibility gate as train_workout_hides.

create table public.train_workout_favourites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  workout_id uuid not null references public.workouts (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, workout_id)
);

create index train_workout_favourites_user_idx
  on public.train_workout_favourites (user_id, created_at desc);

create index train_workout_favourites_workout_idx
  on public.train_workout_favourites (workout_id);

grant select, insert, delete on table public.train_workout_favourites to authenticated;

alter table public.train_workout_favourites enable row level security;

create policy train_workout_favourites_select on public.train_workout_favourites
  for select to authenticated
  using (user_id = auth.uid());

create policy train_workout_favourites_insert on public.train_workout_favourites
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.can_view_workout(workout_id)
  );

create policy train_workout_favourites_delete on public.train_workout_favourites
  for delete to authenticated
  using (user_id = auth.uid());

notify pgrst, 'reload schema';
