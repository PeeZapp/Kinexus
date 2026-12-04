-- Guided budget setup.
--
-- 1. Repeat cycles on budget lines (pay cycles for income, and weekly/fortnightly bills).
--    When repeat_cycle is set, `planned` is the amount per occurrence and the month's
--    budget is planned x the number of occurrences that fall in that month.
-- 2. amount_varies: a direct debit whose amount changes (power, water). These are never
--    auto-posted at the planned amount; the real bank charge (or a reminder) counts instead.
-- 3. Budget tracking start + resumable setup progress on the budget.
-- 4. Remembered shop rules: "always put this shop here" (or ignore it).
-- 5. Bank feed rows pulled only to learn from during setup (status 'history'):
--    kept out of the unsorted inbox and never posted to the budget.

-- 1 + 2. Budget lines ------------------------------------------------------------

alter table public.finance_budget_lines
  add column if not exists repeat_cycle text,
  add column if not exists repeat_anchor_date date,
  add column if not exists amount_varies boolean not null default false;

alter table public.finance_budget_lines
  drop constraint if exists finance_budget_lines_repeat_cycle_check;
alter table public.finance_budget_lines
  add constraint finance_budget_lines_repeat_cycle_check
  check (
    repeat_cycle is null
    or (
      repeat_cycle in ('weekly', 'fortnightly', 'four_weekly', 'semi_monthly', 'monthly')
      and repeat_anchor_date is not null
    )
  );

-- 3. Budget ----------------------------------------------------------------------

alter table public.finance_budgets
  add column if not exists tracking_start_date date,
  add column if not exists setup_step text,
  add column if not exists setup_state jsonb not null default '{}'::jsonb;

alter table public.finance_budgets
  drop constraint if exists finance_budgets_setup_step_check;
alter table public.finance_budgets
  add constraint finance_budgets_setup_step_check
  check (setup_step is null or char_length(setup_step) between 1 and 40);

-- 4. Shop rules ------------------------------------------------------------------

create table if not exists public.finance_budget_merchant_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  budget_id uuid not null references public.finance_budgets (id) on delete cascade,
  merchant_key text not null check (char_length(trim(merchant_key)) > 0),
  action text not null check (action in ('assign', 'ignore')),
  line_id uuid references public.finance_budget_lines (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_budget_merchant_rules_unique unique (budget_id, merchant_key),
  constraint finance_budget_merchant_rules_target_check check (
    (action = 'assign' and line_id is not null) or (action = 'ignore' and line_id is null)
  )
);

create index if not exists finance_budget_merchant_rules_household_idx
  on public.finance_budget_merchant_rules (household_id);
create index if not exists finance_budget_merchant_rules_line_idx
  on public.finance_budget_merchant_rules (line_id);

create or replace function public.finance_budget_merchant_rule_guard()
returns trigger
language plpgsql
as $$
declare
  v_budget public.finance_budgets%rowtype;
  v_line public.finance_budget_lines%rowtype;
begin
  select * into v_budget from public.finance_budgets where id = new.budget_id;
  if not found then
    raise exception 'Budget not found';
  end if;
  if v_budget.household_id <> new.household_id then
    raise exception 'Shop rule must belong to the same household';
  end if;
  if new.line_id is not null then
    select * into v_line from public.finance_budget_lines where id = new.line_id;
    if not found then
      raise exception 'Budget line not found';
    end if;
    if v_line.household_id <> new.household_id or v_line.budget_id <> new.budget_id then
      raise exception 'Shop rule line must belong to the same budget';
    end if;
  end if;
  new.merchant_key = trim(new.merchant_key);
  return new;
end;
$$;

drop trigger if exists finance_budget_merchant_rules_guard on public.finance_budget_merchant_rules;
create trigger finance_budget_merchant_rules_guard
  before insert or update on public.finance_budget_merchant_rules
  for each row execute function public.finance_budget_merchant_rule_guard();

drop trigger if exists finance_budget_merchant_rules_set_updated_at on public.finance_budget_merchant_rules;
create trigger finance_budget_merchant_rules_set_updated_at
  before update on public.finance_budget_merchant_rules
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on table public.finance_budget_merchant_rules to authenticated;

alter table public.finance_budget_merchant_rules enable row level security;

drop policy if exists finance_budget_merchant_rules_select on public.finance_budget_merchant_rules;
drop policy if exists finance_budget_merchant_rules_write on public.finance_budget_merchant_rules;
drop policy if exists finance_budget_merchant_rules_update on public.finance_budget_merchant_rules;
drop policy if exists finance_budget_merchant_rules_delete on public.finance_budget_merchant_rules;

create policy finance_budget_merchant_rules_select on public.finance_budget_merchant_rules
  for select to authenticated using (public.can_view_finances(household_id));
-- Anyone who can sort transactions can teach a rule while sorting.
create policy finance_budget_merchant_rules_write on public.finance_budget_merchant_rules
  for insert to authenticated with check (public.can_enter_budget_amounts(household_id));
create policy finance_budget_merchant_rules_update on public.finance_budget_merchant_rules
  for update to authenticated
  using (public.can_enter_budget_amounts(household_id))
  with check (public.can_enter_budget_amounts(household_id));
create policy finance_budget_merchant_rules_delete on public.finance_budget_merchant_rules
  for delete to authenticated using (public.can_manage_budget_plan(household_id));

alter table public.finance_budget_merchant_rules replica identity full;

do $$
begin
  begin
    alter publication supabase_realtime add table public.finance_budget_merchant_rules;
  exception
    when duplicate_object then null;
  end;
end;
$$;

-- 5. History-only bank feed rows ---------------------------------------------------

alter table public.finance_bank_feed_txns
  drop constraint if exists finance_bank_feed_txns_status_check;
alter table public.finance_bank_feed_txns
  add constraint finance_bank_feed_txns_status_check
  check (status in ('new', 'imported', 'dismissed', 'history'));

create index if not exists finance_bank_feed_txns_history_idx
  on public.finance_bank_feed_txns (household_id, merchant_key) where status = 'history';
