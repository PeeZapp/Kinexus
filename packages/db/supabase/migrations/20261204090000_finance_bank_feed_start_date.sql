-- Date the household chose, when connecting, to bring bank transactions in from.
-- Automatic syncs never fetch earlier than this. Null = legacy feed (start of the month
-- before first sync, the previous default).
alter table public.finance_bank_feeds
  add column if not exists sync_start_date date;
