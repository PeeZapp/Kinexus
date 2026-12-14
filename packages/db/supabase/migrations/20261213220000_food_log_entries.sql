-- Personal food diary for the Nutrition module (macros only).

create table public.food_log_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  person_id uuid not null references public.household_people (id) on delete cascade,
  logged_on date not null,
  slot_key text,
  name text not null
    check (char_length(trim(name)) > 0 and char_length(name) <= 160),
  calories integer not null check (calories >= 0),
  protein integer not null check (protein >= 0),
  carbs integer not null check (carbs >= 0),
  fat integer not null check (fat >= 0),
  source text not null
    check (source in ('manual', 'ai_text', 'ai_photo', 'plan_meal', 'mcp')),
  recipe_id uuid references public.recipes (id) on delete set null,
  note text,
  created_by uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index food_log_entries_person_day_idx
  on public.food_log_entries (household_id, person_id, logged_on);

create index food_log_entries_household_day_idx
  on public.food_log_entries (household_id, logged_on);

create or replace function public.food_log_entries_guard()
returns trigger
language plpgsql
as $$
begin
  new.name := left(trim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g')), 160);
  if new.name = '' then
    raise exception 'Food log entry needs a name';
  end if;
  if new.note is not null then
    new.note := nullif(left(trim(new.note), 500), '');
  end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
  end if;
  if new.created_by is null then
    raise exception 'Food log entry requires created_by';
  end if;
  if not exists (
    select 1
    from public.household_people p
    where p.id = new.person_id
      and p.household_id = new.household_id
  ) then
    raise exception 'Person must belong to the household';
  end if;
  return new;
end;
$$;

create trigger food_log_entries_guard
  before insert or update on public.food_log_entries
  for each row execute function public.food_log_entries_guard();

create trigger food_log_entries_set_updated_at
  before update on public.food_log_entries
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on table public.food_log_entries to authenticated;

alter table public.food_log_entries enable row level security;

create policy food_log_entries_select on public.food_log_entries
  for select to authenticated
  using (public.is_household_member(household_id));

create policy food_log_entries_insert on public.food_log_entries
  for insert to authenticated
  with check (
    public.is_household_member(household_id)
    and created_by = auth.uid()
  );

create policy food_log_entries_update on public.food_log_entries
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy food_log_entries_delete on public.food_log_entries
  for delete to authenticated
  using (public.is_household_member(household_id));
