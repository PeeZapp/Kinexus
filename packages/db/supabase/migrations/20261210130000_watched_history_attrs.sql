-- Watched history attributes: personal history keeps with_family + visibility.
-- Family list membership stays derived for household diary / shared scores.

alter table public.watchlist_items
  add column if not exists with_family boolean not null default false;

alter table public.watchlist_items
  add column if not exists watched_visibility text;

alter table public.watchlist_items
  drop constraint if exists watchlist_items_watched_visibility_check;

alter table public.watchlist_items
  add constraint watchlist_items_watched_visibility_check
  check (
    watched_visibility is null
    or watched_visibility in ('only_me', 'family', 'public')
  );

comment on column public.watchlist_items.with_family is
  'True when logged as watched with family. Meaningful on watched_private history rows.';
comment on column public.watchlist_items.watched_visibility is
  'only_me | family | public. Meaningful on watched_private history rows.';

-- Rename personal watched list for the new mental model.
-- watchlist_list_guard blocks watched-list renames, so bypass it for this one-time update.
alter table public.watchlist_lists disable trigger watchlist_lists_guard;
update public.watchlist_lists
set name = 'Watched'
where kind = 'watched_private'
  and name = 'Private';
alter table public.watchlist_lists enable trigger watchlist_lists_guard;

-- Private-only titles → hidden personal history.
update public.watchlist_items priv
set
  with_family = false,
  watched_visibility = coalesce(priv.watched_visibility, 'only_me')
from public.watchlist_lists priv_list
where priv.list_id = priv_list.id
  and priv_list.kind = 'watched_private'
  and not exists (
    select 1
    from public.watchlist_items fam
    join public.watchlist_lists fam_list
      on fam_list.id = fam.list_id
     and fam_list.kind = 'watched_family'
    where fam.household_id = priv.household_id
      and fam.title_id = priv.title_id
  );

-- Titles already on the family list → with family + family-visible on any matching private row.
update public.watchlist_items priv
set
  with_family = true,
  watched_visibility = case
    when priv.watched_visibility = 'public' then 'public'
    else 'family'
  end
from public.watchlist_lists priv_list
where priv.list_id = priv_list.id
  and priv_list.kind = 'watched_private'
  and exists (
    select 1
    from public.watchlist_items fam
    join public.watchlist_lists fam_list
      on fam_list.id = fam.list_id
     and fam_list.kind = 'watched_family'
    where fam.household_id = priv.household_id
      and fam.title_id = priv.title_id
  );

-- Backfill personal history from family-only rows for the person who logged them.
insert into public.watchlist_items (
  household_id,
  list_id,
  title_id,
  added_by,
  status,
  added_at,
  with_family,
  watched_visibility
)
select
  fam.household_id,
  priv_list.id,
  fam.title_id,
  fam.added_by,
  'watched',
  fam.added_at,
  true,
  'family'
from public.watchlist_items fam
join public.watchlist_lists fam_list
  on fam_list.id = fam.list_id
 and fam_list.kind = 'watched_family'
join public.watchlist_lists priv_list
  on priv_list.household_id = fam.household_id
 and priv_list.kind = 'watched_private'
 and priv_list.created_by is not null
 and priv_list.created_by = fam.added_by
where fam.added_by is not null
  and not exists (
    select 1
    from public.watchlist_items existing
    where existing.list_id = priv_list.id
      and existing.title_id = fam.title_id
  );

-- Public profile rows bump visibility on matching personal history.
update public.watchlist_items priv
set watched_visibility = 'public'
from public.watchlist_lists priv_list
where priv.list_id = priv_list.id
  and priv_list.kind = 'watched_private'
  and priv_list.created_by is not null
  and exists (
    select 1
    from public.watchlist_titles t
    join public.watchlist_public_watched pw
      on pw.user_id = priv_list.created_by
     and pw.tmdb_id = t.tmdb_id
     and pw.media_type::text = t.media_type::text
    where t.id = priv.title_id
  );
