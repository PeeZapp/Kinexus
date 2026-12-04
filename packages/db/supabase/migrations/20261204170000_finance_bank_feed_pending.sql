-- Pending card charges come into the inbox flagged; the sync swaps each for its posted
-- version (matched on the execution timestamp, which the bank keeps the same).
alter table public.finance_bank_feed_txns
  add column if not exists pending boolean not null default false,
  add column if not exists executed_at timestamptz;

create index if not exists finance_bank_feed_txns_pending_idx
  on public.finance_bank_feed_txns (feed_id, account_id) where pending;
