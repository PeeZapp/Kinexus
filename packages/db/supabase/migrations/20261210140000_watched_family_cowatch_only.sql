-- Family diary should only hold co-watched titles.
-- Alone watches that were dual-written for visibility come off the family list.

delete from public.watchlist_items fam
using public.watchlist_lists fam_list
where fam.list_id = fam_list.id
  and fam_list.kind = 'watched_family'
  and exists (
    select 1
    from public.watchlist_items priv
    join public.watchlist_lists priv_list
      on priv_list.id = priv.list_id
     and priv_list.kind = 'watched_private'
    where priv.title_id = fam.title_id
      and priv.household_id = fam.household_id
      and priv_list.created_by is not distinct from fam.added_by
      and priv.with_family = false
  );
