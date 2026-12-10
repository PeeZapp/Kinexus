-- Isolate Assets balance tracking from Budget bank-feed inclusion.
-- `enabled` stays the Budget toggle; `assets_enabled` is Assets-only.

alter table public.finance_bank_feed_accounts
  add column if not exists assets_enabled boolean not null default false;

-- Keep current Assets mirrors: non-card accounts already on for Budget were shown on Assets.
update public.finance_bank_feed_accounts
set assets_enabled = true
where enabled = true
  and coalesce(product_category, '') not ilike '%CRED%';

grant select, update (enabled, assets_enabled) on public.finance_bank_feed_accounts to authenticated;
