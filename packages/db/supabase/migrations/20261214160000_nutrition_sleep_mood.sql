-- Wellbeing: daily sleep + mood (private by default, per-person share flags).

alter table public.nutrition_share_prefs
  add column share_sleep boolean not null default false,
  add column share_mood boolean not null default false;

create or replace function public.can_view_nutrition(p_person_id uuid, p_flag text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_nutrition_person_owner(p_person_id)
    or exists (
      select 1
      from public.nutrition_share_prefs prefs
      where prefs.person_id = p_person_id
        and public.is_household_member(prefs.household_id)
        and case p_flag
          when 'food_log' then prefs.share_food_log
          when 'goals' then prefs.share_goals
          when 'steps' then prefs.share_steps
          when 'weight' then prefs.share_weight
          when 'height' then prefs.share_height
          when 'sleep' then prefs.share_sleep
          when 'mood' then prefs.share_mood
          else false
        end
    );
$$;

-- ---------------------------------------------------------------------------
-- Daily sleep (logged against the wake-up date)
-- ---------------------------------------------------------------------------

create table public.nutrition_daily_sleep (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  logged_on date not null,
  hours numeric(4, 2) not null check (hours >= 0 and hours <= 24),
  quality smallint check (quality is null or (quality between 1 and 5)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (person_id, logged_on)
);

create index nutrition_daily_sleep_person_day_idx
  on public.nutrition_daily_sleep (household_id, person_id, logged_on);

create trigger nutrition_daily_sleep_set_updated_at
  before update on public.nutrition_daily_sleep
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Daily mood
-- ---------------------------------------------------------------------------

create table public.nutrition_daily_mood (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  logged_on date not null,
  score smallint not null check (score between 1 and 5),
  note text check (note is null or char_length(note) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (person_id, logged_on)
);

create index nutrition_daily_mood_person_day_idx
  on public.nutrition_daily_mood (household_id, person_id, logged_on);

create trigger nutrition_daily_mood_set_updated_at
  before update on public.nutrition_daily_mood
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS (same shape as nutrition_daily_steps)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on table public.nutrition_daily_sleep to authenticated;
alter table public.nutrition_daily_sleep enable row level security;

create policy nutrition_daily_sleep_select on public.nutrition_daily_sleep
  for select to authenticated
  using (public.can_view_nutrition(person_id, 'sleep'));

create policy nutrition_daily_sleep_insert on public.nutrition_daily_sleep
  for insert to authenticated
  with check (
    public.is_nutrition_person_owner(person_id)
    and public.is_household_member(household_id)
  );

create policy nutrition_daily_sleep_update on public.nutrition_daily_sleep
  for update to authenticated
  using (public.is_nutrition_person_owner(person_id))
  with check (public.is_nutrition_person_owner(person_id));

create policy nutrition_daily_sleep_delete on public.nutrition_daily_sleep
  for delete to authenticated
  using (public.is_nutrition_person_owner(person_id));

grant select, insert, update, delete on table public.nutrition_daily_mood to authenticated;
alter table public.nutrition_daily_mood enable row level security;

create policy nutrition_daily_mood_select on public.nutrition_daily_mood
  for select to authenticated
  using (public.can_view_nutrition(person_id, 'mood'));

create policy nutrition_daily_mood_insert on public.nutrition_daily_mood
  for insert to authenticated
  with check (
    public.is_nutrition_person_owner(person_id)
    and public.is_household_member(household_id)
  );

create policy nutrition_daily_mood_update on public.nutrition_daily_mood
  for update to authenticated
  using (public.is_nutrition_person_owner(person_id))
  with check (public.is_nutrition_person_owner(person_id));

create policy nutrition_daily_mood_delete on public.nutrition_daily_mood
  for delete to authenticated
  using (public.is_nutrition_person_owner(person_id));
