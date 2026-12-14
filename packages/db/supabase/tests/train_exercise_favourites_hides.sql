-- Manual SQL checks for train_exercise_favourites + train_exercise_hides
-- (after applying 20261214101500).

do $$
declare
  owner uuid := auth.uid();
  eid uuid;
begin
  if owner is null then
    raise exception 'sign in as authenticated user first';
  end if;

  select id into eid
  from public.exercises
  where status = 'active' and merged_into is null
  limit 1;

  if eid is null then
    raise exception 'need at least one active exercise';
  end if;

  insert into public.train_exercise_favourites (user_id, exercise_id)
  values (owner, eid)
  on conflict do nothing;

  if not exists (
    select 1 from public.train_exercise_favourites where user_id = owner and exercise_id = eid
  ) then
    raise exception 'favourite insert failed';
  end if;

  insert into public.train_exercise_hides (exercise_id, user_id)
  values (eid, owner)
  on conflict do nothing;

  if not exists (
    select 1 from public.train_exercise_hides where exercise_id = eid and user_id = owner
  ) then
    raise exception 'hide insert failed';
  end if;

  delete from public.train_exercise_favourites where user_id = owner and exercise_id = eid;
  delete from public.train_exercise_hides where exercise_id = eid and user_id = owner;

  raise notice 'train_exercise_favourites_hides checks ok';
end $$;
