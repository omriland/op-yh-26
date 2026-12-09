-- A shift event gets its שלוחה from the shift's patrol car:
-- ניידת צפון -> צפון, ניידת מרכז -> תל אביב. Private-car shifts are left alone.
-- Safe to re-run.

create or replace function public.shift_vehicle_district_id(p_vehicle public.shift_vehicle_type)
returns uuid
language sql
stable
set search_path = public
as $$
  select d.id
  from public.districts d
  where d.name = case p_vehicle
    when 'patrol_north' then 'צפון'
    when 'patrol_center' then 'תל אביב'
  end
  limit 1;
$$;

revoke all on function public.shift_vehicle_district_id(public.shift_vehicle_type) from public, anon, authenticated;

create or replace function public.events_set_district_from_shift_vehicle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_vehicle public.shift_vehicle_type;
  v_district_id uuid;
begin
  if new.shift_id is null then
    return new;
  end if;

  select s.vehicle_type into v_vehicle
  from public.shifts s
  where s.id = new.shift_id
  for share;

  v_district_id := public.shift_vehicle_district_id(v_vehicle);
  if v_district_id is not null then
    new.district_id := v_district_id;
  end if;
  return new;
end;
$$;

revoke all on function public.events_set_district_from_shift_vehicle() from public, anon, authenticated;

drop trigger if exists events_set_district_from_shift_vehicle on public.events;
create trigger events_set_district_from_shift_vehicle
  before insert or update of shift_id, district_id on public.events
  for each row execute function public.events_set_district_from_shift_vehicle();

create or replace function public.shifts_reapply_event_district()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_district_id uuid;
  v_old_district_id uuid;
  v_saved_skip text;
begin
  v_district_id := public.shift_vehicle_district_id(new.vehicle_type);
  v_old_district_id := public.shift_vehicle_district_id(old.vehicle_type);

  v_saved_skip := current_setting('yahpaz.skip_auto_secondary', true);
  perform set_config('yahpaz.skip_auto_secondary', '1', true);

  update public.events
  set district_id = v_district_id
  where shift_id = new.id
    and district_id is distinct from v_district_id
    -- A car with no district only clears the district the old car had given.
    and (v_district_id is not null or district_id = v_old_district_id);

  perform set_config('yahpaz.skip_auto_secondary', v_saved_skip, true);
  return new;
end;
$$;

revoke all on function public.shifts_reapply_event_district() from public, anon, authenticated;

drop trigger if exists shifts_reapply_event_district on public.shifts;
create trigger shifts_reapply_event_district
  after update of vehicle_type on public.shifts
  for each row
  when (old.vehicle_type is distinct from new.vehicle_type)
  execute function public.shifts_reapply_event_district();

-- Fill of past events. The deploy re-runs this file; a re-run changes nothing.
update public.events e
set district_id = public.shift_vehicle_district_id(s.vehicle_type)
from public.shifts s
where e.shift_id = s.id
  and s.vehicle_type in ('patrol_north', 'patrol_center')
  and public.shift_vehicle_district_id(s.vehicle_type) is not null
  and e.district_id is distinct from public.shift_vehicle_district_id(s.vehicle_type);
