-- Link bank-feed accounts to Assets (finance_accounts) and cache live balances.

alter table public.finance_bank_feed_accounts
  add column if not exists finance_account_id uuid references public.finance_accounts (id) on delete set null,
  add column if not exists balance numeric(14, 2),
  add column if not exists balance_updated_at timestamptz;

create unique index if not exists finance_bank_feed_accounts_finance_account_uidx
  on public.finance_bank_feed_accounts (finance_account_id)
  where finance_account_id is not null;

create index if not exists finance_bank_feed_accounts_finance_account_idx
  on public.finance_bank_feed_accounts (finance_account_id)
  where finance_account_id is not null;
