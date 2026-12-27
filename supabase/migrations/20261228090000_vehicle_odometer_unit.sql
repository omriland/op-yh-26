-- מד אוץ במייל: each vehicle says whether its odometer counts km or miles.
--
-- People type the number the odometer shows. The saved readings (odometer_start,
-- odometer_end) stay raw, exactly as typed. Every total_km stays in km. The unit sits next
-- to the readings (event_responders.odometer_unit, shifts.odometer_unit) and is set by the
-- triggers below from the vehicle, never by a client, so the phone apps need no change to
-- save correct km.
--
-- Every existing vehicle, report and shift is km. No existing number changes: adding a
-- column with a default does not fire triggers, and this file has no data update.
--
-- Trigger order. Before-triggers on one table fire in name order:
--   event_responders_default_vehicle_plate   fills a missing plate
--   event_responders_fill_odometer_unit      (here) reads the unit of that plate
--   event_responders_km_gap_auto_approve     (re-created here) compares in km
--   shifts_fill_odometer_unit                (here) converts a total the phone sent raw
--   shifts_personal_car_odometer_admin       refuses a real change by a non-admin. It must
--                                            see the converted total, or it would refuse a
--                                            phone save that changed nothing.
--
-- Replaces auto_approve_small_km_gap from 20261206120000. That file is no longer applied by
-- the Deploy Edge Functions workflow: its body and its one-time update compare raw readings,
-- which would write miles into total_km. Re-runnable.

alter table public.vehicles
  add column if not exists odometer_unit text not null default 'km';
alter table public.event_responders
  add column if not exists odometer_unit text not null default 'km';
alter table public.shifts
  add column if not exists odometer_unit text not null default 'km';

-- Added once, so a later deploy does not lock and scan the tables again.
do $$
declare
  v_table text;
begin
  foreach v_table in array array['vehicles', 'event_responders', 'shifts'] loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', v_table)::regclass
        and conname = v_table || '_odometer_unit_check'
    ) then
      execute format(
        'alter table public.%I add constraint %I check (odometer_unit in (''km'', ''mi''))',
        v_table, v_table || '_odometer_unit_check'
      );
    end if;
  end loop;
end $$;

comment on column public.vehicles.odometer_unit is
  'What the vehicle''s odometer counts: km or mi. Set by an admin.';
comment on column public.event_responders.odometer_unit is
  'Unit of odometer_start and odometer_end. Set by a trigger from the vehicle; a value sent by a client is ignored. total_km is always km.';
comment on column public.shifts.odometer_unit is
  'Unit of odometer_start and odometer_end. Set by a trigger from the private car; a value sent by a client is ignored. total_km is always km.';

-- The only place in the database that converts. Same factor and rounding as
-- src/lib/odometerUnit.ts. Change both. A km trip is not rounded, as before.
create or replace function public.odometer_trip_km(
  p_start numeric,
  p_end numeric,
  p_unit text
)
returns numeric
language sql
immutable
set search_path = public
as $$
  select case
    when p_unit = 'mi' then round((p_end - p_start) * 1.61)
    else p_end - p_start
  end;
$$;

revoke all on function public.odometer_trip_km(numeric, numeric, text) from public, anon;
grant execute on function public.odometer_trip_km(numeric, numeric, text)
  to authenticated, service_role;

-- The Android app's client library names itself on every request (supabase-kt/3.1.4).
create or replace function public.is_android_app_request()
returns boolean
language plpgsql
stable
set search_path = public
as $$
begin
  return coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-client-info',
    ''
  ) like 'supabase-kt/%';
exception when others then
  return false;
end;
$$;

revoke all on function public.is_android_app_request() from public, anon, authenticated;

create or replace function public.set_responder_odometer_unit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Digits only: the plate is normalized by a trigger that runs later.
  v_plate text := regexp_replace(coalesce(new.vehicle_plate, ''), '\D', '', 'g');
  v_same_plate boolean := false;
  v_vehicle_unit text;
  v_trip numeric;
begin
  if tg_op = 'UPDATE' then
    v_same_plate :=
      v_plate = regexp_replace(coalesce(old.vehicle_plate, ''), '\D', '', 'g')
      and new.responder_id is not distinct from old.responder_id;
  end if;

  if v_same_plate and old.status = 'done' and new.status = 'done' then
    -- A finished report keeps the unit its readings were typed in.
    new.odometer_unit := old.odometer_unit;
  else
    select v.odometer_unit
    into v_vehicle_unit
    from public.vehicles v
    where v.user_id = new.responder_id
      and v_plate <> ''
      and regexp_replace(v.plate_number, '\D', '', 'g') = v_plate
    order by v.archived
    limit 1;

    -- A vehicle that was removed since: the readings keep the unit they had.
    new.odometer_unit := coalesce(
      v_vehicle_unit,
      case when v_same_plate then old.odometer_unit end,
      'km'
    );
  end if;

  -- The Android gap report's "replace" sends end - start as km. On a miles vehicle that
  -- is the raw miles, so save the km the person meant to approve. Only for that app: on the
  -- website a person who types this number means km.
  if tg_op = 'UPDATE'
    and public.is_android_app_request()
    and new.odometer_unit = 'mi'
    and new.status = 'done'
    and old.total_km is not null
    and new.total_km is distinct from old.total_km
    and new.odometer_start is not distinct from old.odometer_start
    and new.odometer_end is not distinct from old.odometer_end
  then
    v_trip := new.odometer_end - new.odometer_start;
    if v_trip > 0 and new.total_km = v_trip then
      new.total_km := public.odometer_trip_km(new.odometer_start, new.odometer_end, 'mi');
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.set_responder_odometer_unit() from public, anon, authenticated;

drop trigger if exists event_responders_fill_odometer_unit on public.event_responders;
create trigger event_responders_fill_odometer_unit
  before insert or update on public.event_responders
  for each row
  execute function public.set_responder_odometer_unit();

create or replace function public.auto_approve_small_km_gap()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- Same limit as KM_GAP_AUTO_APPROVE_LIMIT in src/lib/kmDiscrepancyReport.ts. Change both.
  c_gap_limit constant numeric := 10;
  v_odometer_km numeric;
  v_gap numeric;
begin
  if new.status = 'done'
    and new.total_km is not null
    and new.odometer_start is not null
    and new.odometer_end is not null
  then
    v_odometer_km := public.odometer_trip_km(
      new.odometer_start, new.odometer_end, new.odometer_unit
    );
    v_gap := v_odometer_km - new.total_km;
    if v_gap > 0 and v_gap < c_gap_limit then
      new.total_km := v_odometer_km;
      new.updated_at := now();
    end if;
  end if;
  return new;
end;
$$;

comment on function public.auto_approve_small_km_gap() is
  'Before insert/update on event_responders: when a done participation has an odometer trip in km higher than the lead''s total_km by more than 0 and less than 10, sets total_km to it. Never lowers total_km.';

drop trigger if exists event_responders_km_gap_auto_approve on public.event_responders;
create trigger event_responders_km_gap_auto_approve
  before insert or update of total_km, odometer_start, odometer_end, status, vehicle_plate
  on public.event_responders
  for each row
  execute function public.auto_approve_small_km_gap();

create or replace function public.set_shift_odometer_unit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_same_car boolean := false;
  v_km_changed boolean := true;
  v_vehicle_unit text;
begin
  if tg_op = 'UPDATE' then
    v_same_car := new.vehicle_type = old.vehicle_type
      and new.personal_vehicle_id is not distinct from old.personal_vehicle_id;
    v_km_changed := (new.odometer_start, new.odometer_end, new.total_km)
      is distinct from (old.odometer_start, old.odometer_end, old.total_km);
  end if;

  if v_same_car
    and old.odometer_start is not null and old.odometer_end is not null
    and (new.odometer_start is not null or new.odometer_end is not null)
  then
    -- Documented: a correction is typed in the same unit. Clearing both readings starts over.
    new.odometer_unit := old.odometer_unit;
  elsif new.vehicle_type = 'personal' then
    select v.odometer_unit
    into v_vehicle_unit
    from public.vehicles v
    where v.id = new.personal_vehicle_id;
    -- Deleting an account clears the car of its shifts: the readings keep their unit.
    new.odometer_unit := coalesce(
      v_vehicle_unit,
      case when tg_op = 'UPDATE' and old.vehicle_type = 'personal' then old.odometer_unit end,
      'km'
    );
  else
    new.odometer_unit := 'km';
  end if;

  -- Compute the total here: the Android app sends end - start, and a form opened before an
  -- admin changed the car's unit sends a total in the old unit. A total saved without both
  -- readings stays as it is, and so does an old km shift whose km nobody touches.
  if new.odometer_start is not null
    and new.odometer_end is not null
    and (
      new.odometer_unit = 'mi'
      or (tg_op = 'UPDATE' and old.odometer_unit = 'mi')
      or (new.vehicle_type = 'personal' and v_km_changed)
    )
  then
    new.total_km := public.odometer_trip_km(
      new.odometer_start, new.odometer_end, new.odometer_unit
    );
  end if;

  return new;
end;
$$;

revoke all on function public.set_shift_odometer_unit() from public, anon, authenticated;

drop trigger if exists shifts_fill_odometer_unit on public.shifts;
create trigger shifts_fill_odometer_unit
  before insert or update on public.shifts
  for each row
  execute function public.set_shift_odometer_unit();
