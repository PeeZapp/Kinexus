-- Supersets inside a live session. Sets sharing a superset_id are done together.
alter table public.workout_sets
  add column if not exists superset_id text;

-- New sets join their slot's existing superset; a brand-new slot inherits the
-- saved workout's superset when it matches the plan.
create or replace function public.workout_sets_inherit_superset()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sibling boolean;
begin
  if new.superset_id is not null then
    return new;
  end if;

  select true, ws.superset_id into v_sibling, new.superset_id
  from public.workout_sets ws
  where ws.session_id = new.session_id
    and ws.position = new.position
  limit 1;

  if coalesce(v_sibling, false) then
    return new;
  end if;

  if new.exercise_id is not null then
    select we.superset_id into new.superset_id
    from public.workout_sessions s
    join public.workout_exercises we
      on we.workout_id = s.workout_id
     and we.position = new.position
     and we.exercise_id = new.exercise_id
    where s.id = new.session_id
    limit 1;
  end if;
  return new;
end;
$$;

revoke all on function public.workout_sets_inherit_superset() from public;
revoke all on function public.workout_sets_inherit_superset() from anon;
revoke all on function public.workout_sets_inherit_superset() from authenticated;

drop trigger if exists workout_sets_inherit_superset on public.workout_sets;
create trigger workout_sets_inherit_superset
  before insert on public.workout_sets
  for each row execute function public.workout_sets_inherit_superset();

-- Backfill live (unfinished) sessions so in-progress workouts keep their supersets.
update public.workout_sets ws
set superset_id = we.superset_id
from public.workout_sessions s
join public.workout_exercises we on we.workout_id = s.workout_id
where ws.session_id = s.id
  and s.finished_at is null
  and ws.superset_id is null
  and we.position = ws.position
  and we.exercise_id = ws.exercise_id
  and we.superset_id is not null;

-- Append keeps an explicit superset_id when given.
create or replace function public.append_workout_set(
  p_session_id uuid,
  p_sets jsonb default '[]'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_session public.workout_sessions;
  v_set jsonb;
  v_position integer;
  v_set_index integer;
begin
  v_session := public.assert_owns_workout_session(p_session_id);

  if coalesce(jsonb_array_length(p_sets), 0) = 0 then
    return;
  end if;

  for v_set in select * from jsonb_array_elements(p_sets)
  loop
    v_position := greatest(0, coalesce((v_set ->> 'position')::integer, 0));
    v_set_index := greatest(0, coalesce((v_set ->> 'set_index')::integer, 0));
    insert into public.workout_sets (
      session_id,
      household_id,
      user_id,
      exercise_id,
      exercise_name,
      position,
      set_index,
      weight,
      reps,
      done,
      duration_sec,
      distance_km,
      superset_id
    ) values (
      v_session.id,
      v_session.household_id,
      v_session.user_id,
      nullif(v_set ->> 'exercise_id', '')::uuid,
      left(coalesce(nullif(trim(v_set ->> 'exercise_name'), ''), 'Exercise'), 160),
      v_position,
      v_set_index,
      left(coalesce(v_set ->> 'weight', ''), 40),
      left(coalesce(v_set ->> 'reps', ''), 40),
      coalesce((v_set ->> 'done')::boolean, false),
      case
        when nullif(v_set ->> 'duration_sec', '') is null then null
        else greatest(1, least(86400, (v_set ->> 'duration_sec')::integer))
      end,
      case
        when nullif(v_set ->> 'distance_km', '') is null then null
        else greatest(0, (v_set ->> 'distance_km')::numeric(8, 3))
      end,
      left(nullif(trim(v_set ->> 'superset_id'), ''), 64)
    )
    on conflict (session_id, position, set_index) do nothing;
  end loop;
end;
$$;

revoke all on function public.append_workout_set(uuid, jsonb) from public;
revoke all on function public.append_workout_set(uuid, jsonb) from anon;
grant execute on function public.append_workout_set(uuid, jsonb) to authenticated;

-- Set (or clear) the superset for whole exercise slots.
create or replace function public.set_session_supersets(
  p_session_id uuid,
  p_positions integer[],
  p_superset_id text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assert_owns_workout_session(p_session_id);
  update public.workout_sets
  set superset_id = left(nullif(trim(p_superset_id), ''), 64)
  where session_id = p_session_id
    and position = any(coalesce(p_positions, '{}'::integer[]));
end;
$$;

revoke all on function public.set_session_supersets(uuid, integer[], text) from public;
revoke all on function public.set_session_supersets(uuid, integer[], text) from anon;
grant execute on function public.set_session_supersets(uuid, integer[], text) to authenticated;

-- Reorder exercise slots. p_order lists the session's current positions in the new order;
-- the existing position values are reassigned in ascending order.
create or replace function public.reorder_session_exercises(
  p_session_id uuid,
  p_order integer[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_positions integer[];
  v_index integer;
begin
  perform public.assert_owns_workout_session(p_session_id);

  select coalesce(array_agg(distinct position order by position), '{}'::integer[])
    into v_positions
  from public.workout_sets
  where session_id = p_session_id;

  if cardinality(v_positions) <> coalesce(cardinality(p_order), 0)
     or exists (select 1 from unnest(v_positions) p where not p = any(p_order))
     or (select count(distinct o) from unnest(p_order) o) <> cardinality(v_positions) then
    raise exception 'Order does not match this session';
  end if;

  update public.workout_sets
  set position = -1000000 - position
  where session_id = p_session_id;

  for v_index in 1 .. cardinality(p_order)
  loop
    update public.workout_sets
    set position = v_positions[v_index]
    where session_id = p_session_id
      and position = -1000000 - p_order[v_index];
  end loop;
end;
$$;

revoke all on function public.reorder_session_exercises(uuid, integer[]) from public;
revoke all on function public.reorder_session_exercises(uuid, integer[]) from anon;
grant execute on function public.reorder_session_exercises(uuid, integer[]) to authenticated;
