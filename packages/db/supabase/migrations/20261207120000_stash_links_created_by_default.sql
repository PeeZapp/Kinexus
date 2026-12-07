-- Share/PWA saves sometimes inserted stash_links with created_by = null when
-- React auth state lagged the Supabase JWT. RLS requires created_by = auth.uid(),
-- so those inserts 403'd. Default the column from the JWT when omitted.

alter table public.stash_links
  alter column created_by set default auth.uid();

alter table public.stash_link_collections
  alter column created_by set default auth.uid();

notify pgrst, 'reload schema';
