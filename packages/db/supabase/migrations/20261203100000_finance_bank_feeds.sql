-- OpenFeed (CDR) bank feeds: a household member connects their bank; transactions land in an
-- inbox (finance_bank_feed_txns) for the household to reconcile into budget categories.

create table if not exists public.finance_bank_feeds (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  budget_id uuid not null references public.finance_budgets (id) on delete cascade,
  connected_by uuid not null references auth.users (id) on delete cascade,
  provider text not null default 'openfeed' check (provider in ('openfeed')),
  grant_id text,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'needs_reauth', 'suspended', 'revoked')),
  status_detail text,
  last_synced_at timestamptz,
  last_sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_bank_feeds_household_user_unique unique (household_id, connected_by, provider)
);

create index if not exists finance_bank_feeds_household_idx on public.finance_bank_feeds (household_id);
create index if not exists finance_bank_feeds_active_idx on public.finance_bank_feeds (last_synced_at)
  where status = 'active';

-- Tokens and OAuth flow state. Service role only (no grants to authenticated).
create table if not exists public.finance_bank_feed_secrets (
  feed_id uuid primary key references public.finance_bank_feeds (id) on delete cascade,
  refresh_token_enc text,
  access_token_enc text,
  access_expires_at timestamptz,
  oauth_state text,
  consent_state text,
  pkce_verifier_enc text,
  flow_started_at timestamptz,
  updated_at timestamptz not null default now()
);

create unique index if not exists finance_bank_feed_secrets_oauth_state_idx
  on public.finance_bank_feed_secrets (oauth_state) where oauth_state is not null;
create unique index if not exists finance_bank_feed_secrets_consent_state_idx
  on public.finance_bank_feed_secrets (consent_state) where consent_state is not null;

create table if not exists public.finance_bank_feed_accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  feed_id uuid not null references public.finance_bank_feeds (id) on delete cascade,
  account_id text not null,
  display_name text not null,
  provider_name text,
  masked_number text,
  product_category text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint finance_bank_feed_accounts_unique unique (feed_id, account_id)
);

create index if not exists finance_bank_feed_accounts_household_idx
  on public.finance_bank_feed_accounts (household_id);

create table if not exists public.finance_bank_feed_txns (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  feed_id uuid not null references public.finance_bank_feeds (id) on delete cascade,
  account_id text not null,
  external_id text not null,
  txn_date date not null,
  description text not null,
  merchant_key text not null,
  -- Positive = money in, negative = money out (same as finance_budget_txns).
  amount numeric(14, 2) not null,
  status text not null default 'new' check (status in ('new', 'imported', 'dismissed')),
  budget_txn_id uuid references public.finance_budget_txns (id) on delete set null,
  reconciled_by uuid references auth.users (id) on delete set null,
  reconciled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint finance_bank_feed_txns_unique unique (feed_id, external_id)
);

create index if not exists finance_bank_feed_txns_inbox_idx
  on public.finance_bank_feed_txns (household_id, txn_date desc) where status = 'new';

create or replace function public.finance_bank_feed_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists finance_bank_feeds_touch on public.finance_bank_feeds;
create trigger finance_bank_feeds_touch
  before update on public.finance_bank_feeds
  for each row execute function public.finance_bank_feed_touch();

drop trigger if exists finance_bank_feed_secrets_touch on public.finance_bank_feed_secrets;
create trigger finance_bank_feed_secrets_touch
  before update on public.finance_bank_feed_secrets
  for each row execute function public.finance_bank_feed_touch();

drop trigger if exists finance_bank_feed_accounts_touch on public.finance_bank_feed_accounts;
create trigger finance_bank_feed_accounts_touch
  before update on public.finance_bank_feed_accounts
  for each row execute function public.finance_bank_feed_touch();

alter table public.finance_bank_feeds enable row level security;
alter table public.finance_bank_feed_secrets enable row level security;
alter table public.finance_bank_feed_accounts enable row level security;
alter table public.finance_bank_feed_txns enable row level security;

-- Feeds: visible to finance viewers. Writes go through the API (service role).
drop policy if exists finance_bank_feeds_select on public.finance_bank_feeds;
create policy finance_bank_feeds_select on public.finance_bank_feeds
  for select to authenticated
  using (public.can_view_finances(household_id));

-- Accounts: viewers read; budget planners toggle which accounts feed the budget.
drop policy if exists finance_bank_feed_accounts_select on public.finance_bank_feed_accounts;
create policy finance_bank_feed_accounts_select on public.finance_bank_feed_accounts
  for select to authenticated
  using (public.can_view_finances(household_id));

drop policy if exists finance_bank_feed_accounts_update on public.finance_bank_feed_accounts;
create policy finance_bank_feed_accounts_update on public.finance_bank_feed_accounts
  for update to authenticated
  using (public.can_manage_budget_plan(household_id))
  with check (public.can_manage_budget_plan(household_id));

-- Inbox txns: viewers read; anyone who can enter amounts reconciles (status changes).
drop policy if exists finance_bank_feed_txns_select on public.finance_bank_feed_txns;
create policy finance_bank_feed_txns_select on public.finance_bank_feed_txns
  for select to authenticated
  using (public.can_view_finances(household_id));

drop policy if exists finance_bank_feed_txns_update on public.finance_bank_feed_txns;
create policy finance_bank_feed_txns_update on public.finance_bank_feed_txns
  for update to authenticated
  using (public.can_enter_budget_amounts(household_id))
  with check (public.can_enter_budget_amounts(household_id));

grant select on public.finance_bank_feeds to authenticated;
grant select, update (enabled) on public.finance_bank_feed_accounts to authenticated;
grant select, update (status, budget_txn_id, reconciled_by, reconciled_at)
  on public.finance_bank_feed_txns to authenticated;
revoke all on public.finance_bank_feed_secrets from anon, authenticated;

do $$
begin
  begin
    alter publication supabase_realtime add table public.finance_bank_feeds;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.finance_bank_feed_txns;
  exception
    when duplicate_object then null;
  end;
end;
$$;
