-- Expose public avatar source fields on get_public_profile so creator pages
-- can show Google / Facebook photos instead of only the preset fallback.

drop function if exists public.get_public_profile(text);

create or replace function public.get_public_profile(p_key text)
returns table (
  permanent_id uuid,
  handle text,
  avatar_preset text,
  avatar_source text,
  avatar_google_url text,
  avatar_facebook_id text,
  is_verified boolean,
  bio text,
  links jsonb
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
begin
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

  return query
  select
    p.id,
    public.profile_display_handle(p.username::text, p.global_handle::text),
    public.profile_avatar_preset(p.avatar_url),
    coalesce(p.avatar_source, 'preset')::text,
    case
      when coalesce(p.avatar_source, 'preset') = 'google'
        and p.avatar_google_url is not null
        and p.avatar_google_url like 'https://%'
      then p.avatar_google_url
      else null
    end,
    case
      when coalesce(p.avatar_source, 'preset') = 'facebook'
        and nullif(trim(p.avatar_facebook_id), '') is not null
      then trim(p.avatar_facebook_id)
      else null
    end,
    p.is_verified_creator,
    m.bio,
    coalesce(m.links, '[]'::jsonb)
  from public.profiles p
  left join public.public_profiles_meta m on m.user_id = p.id
  where p.id = v_target;
end;
$$;

revoke all on function public.get_public_profile(text) from public;
revoke all on function public.get_public_profile(text) from anon;
grant execute on function public.get_public_profile(text) to authenticated;
grant execute on function public.get_public_profile(text) to anon;

notify pgrst, 'reload schema';
