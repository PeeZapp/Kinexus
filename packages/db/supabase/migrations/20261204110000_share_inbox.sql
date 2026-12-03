-- Links shared into Kinexus for the Watchlist or Readlist that still need a real
-- movie/show or book picked. They wait in a "To sort" tray on that page.

create table public.share_inbox_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('watchlist', 'readlist')),
  list_id uuid,
  url text,
  title text,
  note text,
  created_at timestamptz not null default now(),
  check (coalesce(nullif(trim(url), ''), nullif(trim(title), ''), nullif(trim(note), '')) is not null)
);

create index share_inbox_items_household_kind_idx
  on public.share_inbox_items (household_id, kind, created_at desc);

alter table public.share_inbox_items enable row level security;

create policy share_inbox_items_select on public.share_inbox_items
  for select to authenticated
  using (public.is_household_member(household_id));

create policy share_inbox_items_insert on public.share_inbox_items
  for insert to authenticated
  with check (public.is_household_member(household_id) and created_by = auth.uid());

create policy share_inbox_items_update on public.share_inbox_items
  for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

create policy share_inbox_items_delete on public.share_inbox_items
  for delete to authenticated
  using (public.is_household_member(household_id));

grant select, insert, update, delete on public.share_inbox_items to authenticated;
