-- Barcode food log source + Open Food Facts cache for repeat scans.

alter table public.food_log_entries
  drop constraint if exists food_log_entries_source_check;

alter table public.food_log_entries
  add constraint food_log_entries_source_check
  check (source in ('manual', 'catalog', 'barcode', 'ai_text', 'ai_photo', 'plan_meal', 'mcp'));

create table public.food_barcode_cache (
  barcode text primary key
    check (barcode ~ '^[0-9]{8,14}$'),
  name text not null
    check (char_length(trim(name)) > 0 and char_length(name) <= 160),
  brands text,
  calories_100g integer not null check (calories_100g >= 0),
  protein_100g integer not null check (protein_100g >= 0),
  carbs_100g integer not null check (carbs_100g >= 0),
  fat_100g integer not null check (fat_100g >= 0),
  serving_qty_g numeric
    check (serving_qty_g is null or serving_qty_g > 0),
  serving_label text,
  fetched_at timestamptz not null default now()
);

alter table public.food_barcode_cache enable row level security;

grant select on table public.food_barcode_cache to authenticated;

create policy food_barcode_cache_select on public.food_barcode_cache
  for select to authenticated
  using (true);

-- Writes only via service role (API cache upsert).
