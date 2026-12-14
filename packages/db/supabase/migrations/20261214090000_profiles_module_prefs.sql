-- Per-user module enablement and in-module page visibility.
-- Null = app defaults (all role-allowed modules / all pages on).

alter table public.profiles
  add column if not exists enabled_modules text[];

alter table public.profiles
  add column if not exists module_page_prefs jsonb;

comment on column public.profiles.enabled_modules is
  'Module keys the user has enabled (excludes today which is always on). Null = all role-allowed modules.';

comment on column public.profiles.module_page_prefs is
  'Per-module page key arrays, e.g. {"meals":["plan","shopping"]}. Null or missing key = all pages for that module.';
