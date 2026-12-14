-- Nutrition privacy (private by default), body metrics, and daily steps.

-- ---------------------------------------------------------------------------
-- Share prefs (one row per person; all flags default private / false)
-- ---------------------------------------------------------------------------

create table public.nutrition_share_prefs (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  share_food_log boolean not null default false,
  share_goals boolean not null default false,
  share_steps boolean not null default false,
  share_weight boolean not null default false,
  share_height boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (person_id)
);

create index nutrition_share_prefs_household_idx
  on public.nutrition_share_prefs (household_id);

create trigger nutrition_share_prefs_set_updated_at
  before update on public.nutrition_share_prefs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Daily steps
-- ---------------------------------------------------------------------------

create table public.nutrition_daily_steps (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  logged_on date not null,
  steps integer not null check (steps >= 0 and steps <= 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (person_id, logged_on)
);

create index nutrition_daily_steps_person_day_idx
  on public.nutrition_daily_steps (household_id, person_id, logged_on);

create trigger nutrition_daily_steps_set_updated_at
  before update on public.nutrition_daily_steps
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Body metrics (current snapshot; column privacy applied in API)
-- ---------------------------------------------------------------------------

create table public.nutrition_body_metrics (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  weight_kg numeric(6, 2) check (weight_kg is null or (weight_kg >= 20 and weight_kg <= 400)),
  height_cm numeric(5, 1) check (height_cm is null or (height_cm >= 80 and height_cm <= 280)),
  sex text check (sex is null or sex in ('male', 'female', 'other')),
  activity text not null default 'moderate'
    check (activity in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (person_id)
);

create index nutrition_body_metrics_household_idx
  on public.nutrition_body_metrics (household_id);

create trigger nutrition_body_metrics_set_updated_at
  before update on public.nutrition_body_metrics
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_nutrition_person_owner(p_person_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.household_people p
    where p.id = p_person_id
      and p.user_id = auth.uid()
  );
$$;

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
          else false
        end
    );
$$;

revoke all on function public.is_nutrition_person_owner(uuid) from public;
revoke all on function public.can_view_nutrition(uuid, text) from public;
grant execute on function public.is_nutrition_person_owner(uuid) to authenticated;
grant execute on function public.can_view_nutrition(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: share prefs (owner only — no family read of private flags)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on table public.nutrition_share_prefs to authenticated;
alter table public.nutrition_share_prefs enable row level security;

create policy nutrition_share_prefs_select on public.nutrition_share_prefs
  for select to authenticated
  using (user_id = auth.uid() and public.is_nutrition_person_owner(person_id));

create policy nutrition_share_prefs_insert on public.nutrition_share_prefs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_nutrition_person_owner(person_id)
    and public.is_household_member(household_id)
  );

create policy nutrition_share_prefs_update on public.nutrition_share_prefs
  for update to authenticated
  using (user_id = auth.uid() and public.is_nutrition_person_owner(person_id))
  with check (user_id = auth.uid() and public.is_nutrition_person_owner(person_id));

create policy nutrition_share_prefs_delete on public.nutrition_share_prefs
  for delete to authenticated
  using (user_id = auth.uid() and public.is_nutrition_person_owner(person_id));

-- ---------------------------------------------------------------------------
-- RLS: daily steps
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on table public.nutrition_daily_steps to authenticated;
alter table public.nutrition_daily_steps enable row level security;

create policy nutrition_daily_steps_select on public.nutrition_daily_steps
  for select to authenticated
  using (public.can_view_nutrition(person_id, 'steps'));

create policy nutrition_daily_steps_insert on public.nutrition_daily_steps
  for insert to authenticated
  with check (
    public.is_nutrition_person_owner(person_id)
    and public.is_household_member(household_id)
  );

create policy nutrition_daily_steps_update on public.nutrition_daily_steps
  for update to authenticated
  using (public.is_nutrition_person_owner(person_id))
  with check (public.is_nutrition_person_owner(person_id));

create policy nutrition_daily_steps_delete on public.nutrition_daily_steps
  for delete to authenticated
  using (public.is_nutrition_person_owner(person_id));

-- ---------------------------------------------------------------------------
-- RLS: body metrics (row visible if weight or height shared; API nulls fields)
-- ---------------------------------------------------------------------------

grant select, insert, update, delete on table public.nutrition_body_metrics to authenticated;
alter table public.nutrition_body_metrics enable row level security;

create policy nutrition_body_metrics_select on public.nutrition_body_metrics
  for select to authenticated
  using (
    public.is_nutrition_person_owner(person_id)
    or public.can_view_nutrition(person_id, 'weight')
    or public.can_view_nutrition(person_id, 'height')
  );

create policy nutrition_body_metrics_insert on public.nutrition_body_metrics
  for insert to authenticated
  with check (
    public.is_nutrition_person_owner(person_id)
    and public.is_household_member(household_id)
  );

create policy nutrition_body_metrics_update on public.nutrition_body_metrics
  for update to authenticated
  using (public.is_nutrition_person_owner(person_id))
  with check (public.is_nutrition_person_owner(person_id));

create policy nutrition_body_metrics_delete on public.nutrition_body_metrics
  for delete to authenticated
  using (public.is_nutrition_person_owner(person_id));

-- ---------------------------------------------------------------------------
-- Tighten food_log_entries (owner always; household only when share_food_log)
-- ---------------------------------------------------------------------------

drop policy if exists food_log_entries_select on public.food_log_entries;
drop policy if exists food_log_entries_insert on public.food_log_entries;
drop policy if exists food_log_entries_update on public.food_log_entries;
drop policy if exists food_log_entries_delete on public.food_log_entries;

create policy food_log_entries_select on public.food_log_entries
  for select to authenticated
  using (public.can_view_nutrition(person_id, 'food_log'));

create policy food_log_entries_insert on public.food_log_entries
  for insert to authenticated
  with check (
    public.is_nutrition_person_owner(person_id)
    and public.is_household_member(household_id)
    and created_by = auth.uid()
  );

create policy food_log_entries_update on public.food_log_entries
  for update to authenticated
  using (public.is_nutrition_person_owner(person_id))
  with check (public.is_nutrition_person_owner(person_id));

create policy food_log_entries_delete on public.food_log_entries
  for delete to authenticated
  using (public.is_nutrition_person_owner(person_id));

-- ---------------------------------------------------------------------------
-- Tighten nutrition_goals: household default stays shared; person goals private
-- ---------------------------------------------------------------------------

drop policy if exists nutrition_goals_all on public.nutrition_goals;

create policy nutrition_goals_select on public.nutrition_goals
  for select to authenticated
  using (
    public.is_household_member(household_id)
    and (
      person_id is null
      or public.can_view_nutrition(person_id, 'goals')
    )
  );

create policy nutrition_goals_insert on public.nutrition_goals
  for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and (
      person_id is null
      or public.is_nutrition_person_owner(person_id)
    )
  );

create policy nutrition_goals_update on public.nutrition_goals
  for update to authenticated
  using (
    public.is_household_member(household_id)
    and (
      person_id is null
      or public.is_nutrition_person_owner(person_id)
    )
  )
  with check (
    public.is_household_member(household_id)
    and (
      person_id is null
      or public.is_nutrition_person_owner(person_id)
    )
  );

create policy nutrition_goals_delete on public.nutrition_goals
  for delete to authenticated
  using (
    public.is_household_member(household_id)
    and (
      person_id is null
      or public.is_nutrition_person_owner(person_id)
    )
  );
