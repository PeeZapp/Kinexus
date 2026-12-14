-- Optional header + notes on plan-day intents (no workout required).
alter table public.training_plan_days
  add column if not exists title text,
  add column if not exists notes text;
