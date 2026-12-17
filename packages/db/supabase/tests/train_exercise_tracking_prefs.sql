-- Manual SQL checks for train_exercise_tracking_prefs
do $$
declare
  owner uuid := auth.uid();
  eid uuid;
begin
  if owner is null then
    raise exception 'sign in first';
  end if;

  select id into eid from public.exercises where scope = 'global' limit 1;
  if eid is null then
    raise exception 'need a global exercise';
  end if;

  insert into public.train_exercise_tracking_prefs (user_id, exercise_id, target_unit)
  values (owner, eid, 'min')
  on conflict (user_id, exercise_id) do update
    set target_unit = excluded.target_unit, updated_at = now();

  if not exists (
    select 1 from public.train_exercise_tracking_prefs
    where user_id = owner and exercise_id = eid and target_unit = 'min'
  ) then
    raise exception 'upsert failed';
  end if;

  update public.train_exercise_tracking_prefs
  set target_unit = 'sec'
  where user_id = owner and exercise_id = eid;

  if not exists (
    select 1 from public.train_exercise_tracking_prefs
    where user_id = owner and exercise_id = eid and target_unit = 'sec'
  ) then
    raise exception 'update failed';
  end if;

  delete from public.train_exercise_tracking_prefs
  where user_id = owner and exercise_id = eid;

  raise notice 'train_exercise_tracking_prefs checks ok';
end;
$$;
