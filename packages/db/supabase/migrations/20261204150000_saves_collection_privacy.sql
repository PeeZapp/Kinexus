-- Saves: the collection is the only source of privacy for saved links.
-- You can see a link if you can see any collection it is in. A link in no
-- collection is visible only to its creator (and the household owner).
-- Per-link visibility and per-link people are removed.

-- 1. Drop policies that read the per-link columns.
drop policy if exists stash_links_select on public.stash_links;
drop policy if exists stash_links_update on public.stash_links;
drop policy if exists stash_links_delete on public.stash_links;
drop policy if exists stash_link_collection_items_select on public.stash_link_collection_items;
drop policy if exists stash_link_collection_items_write on public.stash_link_collection_items;

-- 2. Remove per-link sharing.
drop table if exists public.stash_link_people;
drop function if exists public.link_shared_with_me(uuid);

alter table public.stash_links drop constraint if exists stash_links_visibility_check;
alter table public.stash_links drop column if exists visibility;

-- 3. Access through collections (security definer avoids RLS recursion
--    between stash_links and stash_link_collection_items).
create or replace function public.can_view_link_collection(_collection_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.stash_link_collections c
    where c.id = _collection_id
      and public.can_view_shared(c.household_id, c.created_by, c.visibility, public.collection_shared_with_me(c.id))
  );
$$;

create or replace function public.can_edit_link_collection(_collection_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.stash_link_collections c
    where c.id = _collection_id
      and public.can_edit_shared(c.household_id, c.created_by, c.visibility, public.collection_shared_with_me(c.id), false)
  );
$$;

create or replace function public.can_view_link(_link_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.stash_links l
    where l.id = _link_id
      and (
        public.can_view_shared(l.household_id, l.created_by, 'private', false)
        or exists (
          select 1
          from public.stash_link_collection_items i
          where i.link_id = l.id
            and public.can_view_link_collection(i.collection_id)
        )
      )
  );
$$;

create or replace function public.can_edit_link(_link_id uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.stash_links l
    where l.id = _link_id
      and (
        public.can_edit_shared(l.household_id, l.created_by, 'private', false, false)
        or exists (
          select 1
          from public.stash_link_collection_items i
          where i.link_id = l.id
            and public.can_edit_link_collection(i.collection_id)
        )
      )
  );
$$;

grant execute on function public.can_view_link_collection(uuid) to authenticated;
grant execute on function public.can_edit_link_collection(uuid) to authenticated;
grant execute on function public.can_view_link(uuid) to authenticated;
grant execute on function public.can_edit_link(uuid) to authenticated;

-- 4. Policies.
create policy stash_links_select on public.stash_links
  for select to authenticated
  using (public.can_view_link(id));

create policy stash_links_update on public.stash_links
  for update to authenticated
  using (public.can_edit_link(id))
  with check (public.can_edit_link(id));

create policy stash_links_delete on public.stash_links
  for delete to authenticated
  using (public.can_edit_link(id));

-- Membership rows are visible only for collections you can see, so a link
-- never reveals the private collections it also sits in.
create policy stash_link_collection_items_select on public.stash_link_collection_items
  for select to authenticated
  using (public.can_view_link_collection(collection_id));

create policy stash_link_collection_items_insert on public.stash_link_collection_items
  for insert to authenticated
  with check (
    public.can_edit_link_collection(collection_id)
    and public.can_view_link(link_id)
  );

create policy stash_link_collection_items_update on public.stash_link_collection_items
  for update to authenticated
  using (public.can_edit_link_collection(collection_id))
  with check (
    public.can_edit_link_collection(collection_id)
    and public.can_view_link(link_id)
  );

create policy stash_link_collection_items_delete on public.stash_link_collection_items
  for delete to authenticated
  using (public.can_edit_link_collection(collection_id));

notify pgrst, 'reload schema';
