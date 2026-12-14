-- Crypto wallets: public addresses per household, with balances read from each chain.

create table public.finance_crypto_wallets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  chain text not null check (char_length(trim(chain)) > 0),
  address text not null check (char_length(trim(address)) between 3 and 200),
  label text,
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, chain, address)
);

create index finance_crypto_wallets_household_idx on public.finance_crypto_wallets (household_id);

create trigger finance_crypto_wallets_set_updated_at
  before update on public.finance_crypto_wallets
  for each row execute function public.set_updated_at();

create table public.finance_crypto_wallet_balances (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  wallet_id uuid not null references public.finance_crypto_wallets (id) on delete cascade,
  asset_key text not null check (char_length(asset_key) > 0),
  symbol text not null,
  name text,
  units numeric not null default 0 check (units >= 0),
  last_price numeric check (last_price is null or last_price >= 0),
  priced_at timestamptz,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (wallet_id, asset_key)
);

create index finance_crypto_wallet_balances_household_idx on public.finance_crypto_wallet_balances (household_id);

create trigger finance_crypto_wallet_balances_set_updated_at
  before update on public.finance_crypto_wallet_balances
  for each row execute function public.set_updated_at();

grant select, insert, update, delete on table public.finance_crypto_wallets to authenticated;
grant select, insert, update, delete on table public.finance_crypto_wallet_balances to authenticated;

alter table public.finance_crypto_wallets enable row level security;
alter table public.finance_crypto_wallet_balances enable row level security;

create policy finance_crypto_wallets_select on public.finance_crypto_wallets
  for select to authenticated
  using (public.is_household_member(household_id));

create policy finance_crypto_wallets_insert on public.finance_crypto_wallets
  for insert to authenticated
  with check (public.has_household_role(household_id, array['owner', 'admin']::public.household_role[]));

create policy finance_crypto_wallets_update on public.finance_crypto_wallets
  for update to authenticated
  using (public.has_household_role(household_id, array['owner', 'admin']::public.household_role[]))
  with check (public.has_household_role(household_id, array['owner', 'admin']::public.household_role[]));

create policy finance_crypto_wallets_delete on public.finance_crypto_wallets
  for delete to authenticated
  using (public.has_household_role(household_id, array['owner', 'admin']::public.household_role[]));

create policy finance_crypto_wallet_balances_select on public.finance_crypto_wallet_balances
  for select to authenticated
  using (public.is_household_member(household_id));

create policy finance_crypto_wallet_balances_insert on public.finance_crypto_wallet_balances
  for insert to authenticated
  with check (
    public.has_household_role(household_id, array['owner', 'admin']::public.household_role[])
    and exists (
      select 1 from public.finance_crypto_wallets w
      where w.id = wallet_id and w.household_id = finance_crypto_wallet_balances.household_id
    )
  );

create policy finance_crypto_wallet_balances_update on public.finance_crypto_wallet_balances
  for update to authenticated
  using (public.has_household_role(household_id, array['owner', 'admin']::public.household_role[]))
  with check (public.has_household_role(household_id, array['owner', 'admin']::public.household_role[]));

create policy finance_crypto_wallet_balances_delete on public.finance_crypto_wallet_balances
  for delete to authenticated
  using (public.has_household_role(household_id, array['owner', 'admin']::public.household_role[]));

alter table public.finance_crypto_wallets replica identity full;
alter table public.finance_crypto_wallet_balances replica identity full;

do $$
begin
  begin
    alter publication supabase_realtime add table public.finance_crypto_wallets;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.finance_crypto_wallet_balances;
  exception
    when duplicate_object then null;
  end;
end;
$$;
