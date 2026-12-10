-- grant_catalog_owner_access was writing Google picture URLs into profiles.avatar_url.
-- After avatar presets, that raises and ensure_catalog_owner_access fails, which made
-- useCreator treat approved catalog owners as non-creators (no Publish to library).
-- Avatar provider fields are server-managed; this grant must not touch them.

create or replace function public.grant_catalog_owner_access(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_meta jsonb;
  v_name text;
begin
  if p_uid is null then
    return;
  end if;

  select lower(trim(coalesce(email, ''))), raw_user_meta_data
  into v_email, v_meta
  from auth.users
  where id = p_uid;

  if v_email is null or v_email = '' then
    return;
  end if;

  if not exists (
    select 1 from public.platform_staff_bootstrap_emails where email = v_email
  ) then
    return;
  end if;

  v_name := coalesce(
    nullif(v_meta ->> 'full_name', ''),
    nullif(v_meta ->> 'name', ''),
    split_part(v_email, '@', 1)
  );

  update public.profiles
  set email = coalesce(v_email, email),
      display_name = coalesce(nullif(display_name, ''), v_name),
      updated_at = now()
  where id = p_uid;

  if not found then
    insert into public.profiles (
      id,
      display_name,
      email,
      global_handle,
      avatar_url,
      avatar_source,
      avatar_google_url,
      avatar_facebook_id
    )
    values (
      p_uid,
      v_name,
      v_email,
      public.generate_unique_permanent_handle(),
      null,
      'preset',
      null,
      null
    );
  end if;

  insert into public.platform_staff (user_id, invited_by)
  values (p_uid, null)
  on conflict (user_id) do nothing;

  insert into public.catalog_editors (user_id)
  values (p_uid)
  on conflict (user_id) do nothing;

  insert into public.creators (
    user_id, status, display_name, approved_at, revoked_at, revoked_reason, updated_at
  )
  values (p_uid, 'approved', v_name, now(), null, null, now())
  on conflict (user_id) do update
    set status = 'approved',
        display_name = coalesce(public.creators.display_name, excluded.display_name),
        approved_at = coalesce(public.creators.approved_at, now()),
        revoked_at = null,
        revoked_reason = null,
        updated_at = now();
end;
$$;
