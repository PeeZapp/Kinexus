-- Allow catalog-sourced food log entries (search + portion, no AI).

alter table public.food_log_entries
  drop constraint if exists food_log_entries_source_check;

alter table public.food_log_entries
  add constraint food_log_entries_source_check
  check (source in ('manual', 'catalog', 'ai_text', 'ai_photo', 'plan_meal', 'mcp'));
