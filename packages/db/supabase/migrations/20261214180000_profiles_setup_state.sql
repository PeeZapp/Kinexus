-- First-run setup state per user: wizard choice, per-section progress, dismissed nudges.
-- NULL = never asked (new sign-ups get the first-run prompt).
-- Existing users are marked 'existing' so they are never prompted or nudged.

alter table public.profiles
  add column if not exists setup_state jsonb;

update public.profiles
set setup_state = jsonb_build_object('choice', 'existing')
where setup_state is null;
