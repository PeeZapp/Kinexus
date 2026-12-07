-- Same auth.uid() default for the other share-target write tables.
-- Watchlist/Readlist share inbox RLS also requires created_by = auth.uid().

alter table public.share_inbox_items
  alter column created_by set default auth.uid();

alter table public.stash_products
  alter column created_by set default auth.uid();

alter table public.stash_lists
  alter column created_by set default auth.uid();

alter table public.watchlist_lists
  alter column created_by set default auth.uid();

alter table if exists public.watchlist_titles
  alter column created_by set default auth.uid();

alter table if exists public.readlist_lists
  alter column created_by set default auth.uid();

notify pgrst, 'reload schema';
