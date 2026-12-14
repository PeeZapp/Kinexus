-- Per-user exercise favourites + hides (not household): default visible;
-- favourites surface first when building workouts; hidden stay out of pickers.

create table public.train_exercise_favourites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

create index train_exercise_favourites_user_idx
  on public.train_exercise_favourites (user_id, created_at desc);

create index train_exercise_favourites_exercise_idx
  on public.train_exercise_favourites (exercise_id);

create table public.train_exercise_hides (
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (exercise_id, user_id)
);

create index train_exercise_hides_user_idx
  on public.train_exercise_hides (user_id, created_at desc);

create index train_exercise_hides_exercise_idx
  on public.train_exercise_hides (exercise_id);

grant select, insert, delete on table public.train_exercise_favourites to authenticated;
grant select, insert, delete on table public.train_exercise_hides to authenticated;

alter table public.train_exercise_favourites enable row level security;
alter table public.train_exercise_hides enable row level security;

create policy train_exercise_favourites_select on public.train_exercise_favourites
  for select to authenticated
  using (user_id = auth.uid());

create policy train_exercise_favourites_insert on public.train_exercise_favourites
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

create policy train_exercise_favourites_delete on public.train_exercise_favourites
  for delete to authenticated
  using (user_id = auth.uid());

create policy train_exercise_hides_select on public.train_exercise_hides
  for select to authenticated
  using (user_id = auth.uid());

create policy train_exercise_hides_insert on public.train_exercise_hides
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

create policy train_exercise_hides_delete on public.train_exercise_hides
  for delete to authenticated
  using (user_id = auth.uid());

notify pgrst, 'reload schema';
