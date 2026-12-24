-- Kilometres are optional on a shift driven in a patrol car (ניידת צפון, ניידת מרכז).
--
-- Such a shift is closed once it has shift-born events and all of them are done, with or
-- without the odometer readings. A patrol shift with no events still needs both readings,
-- or it would be closed the moment it is created. Private-car shifts do not change.
--
-- Recreates refresh_shift_log_status from 20260824073000_shift_status_explicit.sql with
-- only that rule added, and recomputes also when the vehicle of a shift changes. The web
-- app holds the same rule in src/lib/shiftLogStatus.ts. No other file that the deploy
-- replays recreates this function or its trigger. Idempotent.

create or replace function public.refresh_shift_log_status(p_shift_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start numeric;
  v_end numeric;
  v_vehicle_type public.shift_vehicle_type;
  v_shift_done boolean;
  v_has_events boolean;
  v_all_events_done boolean;
  v_any_started boolean;
  v_next public.shift_status;
begin
  select s.odometer_start, s.odometer_end, s.vehicle_type
    into v_start, v_end, v_vehicle_type
  from public.shifts s
  where s.id = p_shift_id;

  if not found then
    return;
  end if;

  v_shift_done := v_start is not null and v_end is not null;

  select
    count(*) > 0,
    coalesce(bool_and(e.status = 'done'), true),
    coalesce(bool_or(
      e.status = 'done'
      or nullif(btrim(coalesce(e.police_event_id, '')), '') is not null
      or nullif(btrim(coalesce(e.treatment_detail, '')), '') is not null
      or nullif(btrim(coalesce(e.treatment_notes, '')), '') is not null
      or e.road_id is not null
      or nullif(btrim(coalesce(e.location, '')), '') is not null
      or exists (
        select 1
        from public.event_treated_vehicles t
        where t.event_id = e.id
          and coalesce(t.quantity, 0) > 0
      )
    ), false)
  into v_has_events, v_all_events_done, v_any_started
  from public.events e
  where e.shift_id = p_shift_id
    and e.origin = 'shift';

  if v_all_events_done
     and (v_shift_done or (v_has_events and v_vehicle_type in ('patrol_north', 'patrol_center'))) then
    v_next := 'closed';
  elsif v_shift_done or v_start is not null or v_end is not null or v_any_started then
    v_next := 'draft';
  else
    v_next := 'in_progress';
  end if;

  update public.shifts
  set status = v_next
  where id = p_shift_id
    and status is distinct from v_next;
end;
$$;

revoke all on function public.refresh_shift_log_status(uuid) from public;
grant execute on function public.refresh_shift_log_status(uuid) to authenticated;

drop trigger if exists trg_refresh_shift_log_status_from_shift on public.shifts;
create trigger trg_refresh_shift_log_status_from_shift
after insert or update of odometer_start, odometer_end, vehicle_type on public.shifts
for each row
execute function public.trg_refresh_shift_log_status_from_shift();

-- Patrol shifts already saved without both readings follow the new rule too.
do $$
declare
  v_shift_id uuid;
begin
  for v_shift_id in
    select s.id
    from public.shifts s
    where s.vehicle_type in ('patrol_north', 'patrol_center')
      and s.status is distinct from 'closed'
      and (s.odometer_start is null or s.odometer_end is null)
  loop
    perform public.refresh_shift_log_status(v_shift_id);
  end loop;
end;
$$;

comment on column public.shifts.status is
  'Derived from logging: in_progress = ממתין לתיעוד (nothing logged); draft = תועד חלקית (partial); closed = נסגרה (every shift-born event done, plus both odometers unless it is a patrol car shift with events).';
