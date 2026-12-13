-- Saves create uses insert().select(), which needs SELECT RLS to pass on the
-- brand-new row (INSERT ... RETURNING). After collection-privacy, SELECT used
-- can_view_link(id), which re-queries stash_links and cannot see the in-flight
-- row — every paste/share save then failed with "violates row-level security".
-- Evaluate the NEW row's columns directly (same rules as can_view_link).

drop policy if exists stash_links_select on public.stash_links;

create policy stash_links_select on public.stash_links
  for select to authenticated
  using (
    public.can_view_shared(household_id, created_by, 'private', false)
    or exists (
      select 1
      from public.stash_link_collection_items i
      where i.link_id = id
        and public.can_view_link_collection(i.collection_id)
    )
  );

notify pgrst, 'reload schema';
