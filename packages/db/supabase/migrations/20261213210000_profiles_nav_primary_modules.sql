-- Per-user mobile nav: which modules sit as primary tabs (Today is always pinned).
-- Ordered list of module keys excluding 'today'. Cap enforced in the app (max 4).

alter table public.profiles
  add column if not exists nav_primary_modules text[];

comment on column public.profiles.nav_primary_modules is
  'Ordered module keys for mobile primary tabs (excludes today). Null = app defaults.';
