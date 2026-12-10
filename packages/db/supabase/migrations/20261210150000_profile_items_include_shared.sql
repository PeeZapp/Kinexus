-- Public profile tabs should list link-shared workouts/plans/watchlists too.
-- visibility=global remains the catalog Everyone publish; is_shared is URL share.

create or replace function public.get_profile_items(
  p_key text,
  p_kind text,
  p_limit integer default 20,
  p_cursor text default null
)
returns table (
  id uuid,
  kind text,
  title text,
  image_url text,
  published_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_hidden boolean;
  v_kind text := lower(trim(both from coalesce(p_kind, '')));
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 50);
  v_cursor_at timestamptz;
  v_cursor_id uuid;
  v_parts text[];
begin
  if v_kind not in ('recipe', 'workout', 'plan', 'watchlist') then
    raise exception 'kind must be recipe, workout, plan, or watchlist';
  end if;

  v_target := public.resolve_profile_user_id(p_key);
  if v_target is null then
    return;
  end if;

  if public.profile_viewer_blocked(v_uid, v_target) then
    return;
  end if;

  select coalesce(m.is_hidden, false) into v_hidden
  from public.public_profiles_meta m
  where m.user_id = v_target;
  v_hidden := coalesce(v_hidden, false);
  if v_hidden and (v_uid is null or v_uid is distinct from v_target) then
    return;
  end if;

  if p_cursor is not null and trim(p_cursor) <> '' then
    v_parts := string_to_array(trim(p_cursor), '|');
    if array_length(v_parts, 1) is distinct from 2 then
      raise exception 'Invalid cursor';
    end if;
    begin
      v_cursor_at := v_parts[1]::timestamptz;
      v_cursor_id := v_parts[2]::uuid;
    exception when others then
      raise exception 'Invalid cursor';
    end;
  end if;

  if v_kind = 'recipe' then
    return query
    select
      r.id,
      'recipe'::text,
      r.name,
      r.image_url,
      coalesce(r.creator_published_at, r.updated_at)
    from public.recipes r
    where r.created_by = v_target
      and r.is_public = true
      and r.removed = false
      and r.creator_published_at is not null
      and r.household_id is null
      and (
        v_cursor_at is null
        or (coalesce(r.creator_published_at, r.updated_at), r.id)
             < (v_cursor_at, v_cursor_id)
      )
    order by coalesce(r.creator_published_at, r.updated_at) desc, r.id desc
    limit v_limit;
    return;
  end if;

  if v_kind = 'workout' then
    return query
    select
      w.id,
      'workout'::text,
      w.name,
      null::text,
      w.updated_at
    from public.workouts w
    where w.created_by = v_target
      and (w.visibility = 'global' or coalesce(w.is_shared, false))
      and (
        v_cursor_at is null
        or (w.updated_at, w.id) < (v_cursor_at, v_cursor_id)
      )
    order by w.updated_at desc, w.id desc
    limit v_limit;
    return;
  end if;

  if v_kind = 'plan' then
    return query
    select
      tp.id,
      'plan'::text,
      tp.name,
      null::text,
      tp.created_at
    from public.training_plans tp
    where tp.owner_id = v_target
      and (tp.visibility = 'global' or coalesce(tp.is_shared, false))
      and (
        v_cursor_at is null
        or (tp.created_at, tp.id) < (v_cursor_at, v_cursor_id)
      )
    order by tp.created_at desc, tp.id desc
    limit v_limit;
    return;
  end if;

  -- watchlist
  return query
  select
    l.id,
    'watchlist'::text,
    l.name,
    null::text,
    l.updated_at
  from public.watchlist_lists l
  where l.created_by = v_target
    and (l.visibility = 'global' or coalesce(l.is_shared, false))
    and (
      v_cursor_at is null
      or (l.updated_at, l.id) < (v_cursor_at, v_cursor_id)
    )
  order by l.updated_at desc, l.id desc
  limit v_limit;
end;
$$;

revoke all on function public.get_profile_items(text, text, integer, text) from public;
revoke all on function public.get_profile_items(text, text, integer, text) from anon;
grant execute on function public.get_profile_items(text, text, integer, text) to authenticated;
grant execute on function public.get_profile_items(text, text, integer, text) to anon;
