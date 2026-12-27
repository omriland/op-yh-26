-- Checks for 20261228090000_vehicle_odometer_unit.sql.
--
-- For a throwaway local Postgres only, never for the Supabase project. It builds a small
-- stand-in schema, loads the real private-car guard and small-gap rule and then this
-- migration, and checks the behaviour. Run from the repository root:
--
--   createdb unit_check && psql -v ON_ERROR_STOP=1 -d unit_check -f supabase/tests/vehicle_odometer_unit.sql
--
-- Each check raises an exception when the behaviour is wrong and prints a notice when it is right.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;

create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select '00000000-0000-0000-0000-00000000000a'::uuid
$$;
-- The signed-in person's role is a setting, so a check can switch it.
create function public.has_role(p_user uuid, p_role text) returns boolean language sql stable as $$
  select current_setting('unitcheck.role', true) = p_role
$$;

create type public.shift_vehicle_type as enum ('patrol_north', 'patrol_center', 'personal');

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  plate_number text not null,
  archived boolean not null default false
);
create table public.event_responders (
  id text primary key,
  responder_id uuid not null,
  vehicle_plate text,
  odometer_start numeric,
  odometer_end numeric,
  total_km numeric,
  status text not null default 'in_progress',
  route text,
  updated_at timestamptz not null default now()
);
create table public.shifts (
  id text primary key,
  vehicle_type public.shift_vehicle_type not null,
  personal_vehicle_id uuid references public.vehicles (id),
  odometer_start numeric,
  odometer_end numeric,
  total_km numeric,
  notes text
);

create function pg_temp.expect(p_got anyelement, p_expected anyelement, p_what text) returns void
language plpgsql as $$
begin
  if p_got is distinct from p_expected then
    raise exception 'WRONG: % (expected %, got %)', p_what, p_expected, p_got;
  end if;
  raise notice 'ok: %', p_what;
end $$;
create function pg_temp.report_km(p_id text) returns numeric language sql as $$
  select total_km from public.event_responders where id = p_id
$$;
create function pg_temp.shift_km(p_id text) returns numeric language sql as $$
  select total_km from public.shifts where id = p_id
$$;

\i supabase/migrations/20261209130100_personal_car_odometer_admin_only.sql
\i supabase/migrations/20261206120000_km_gap_auto_approve_small.sql

\set noa '''11111111-1111-1111-1111-111111111111'''
\set dan '''22222222-2222-2222-2222-222222222222'''
\set ford '''aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'''
\set mazda '''bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'''

set unitcheck.role = 'admin';

-- Saved before the change.
insert into public.vehicles (id, user_id, plate_number) values
  (:ford, :noa, '12-345-67'), (:mazda, :noa, '765-43-210');
insert into public.event_responders (id, responder_id, vehicle_plate, odometer_start, odometer_end, total_km, status)
values ('before', :noa, '12-345-67', 100, 130, 12, 'done');
insert into public.shifts (id, vehicle_type, personal_vehicle_id, odometer_start, odometer_end, total_km)
values ('before', 'personal', :ford, 100, 155, 55);

\i supabase/migrations/20261228090000_vehicle_odometer_unit.sql
\i supabase/migrations/20261228090000_vehicle_odometer_unit.sql

create function pg_temp.report_unit(p_id text) returns text language sql as $$
  select odometer_unit from public.event_responders where id = p_id
$$;
create function pg_temp.shift_unit(p_id text) returns text language sql as $$
  select odometer_unit from public.shifts where id = p_id
$$;

select pg_temp.expect((select count(*) from public.vehicles where odometer_unit <> 'km'), 0::bigint, 'every existing vehicle counts km');
select pg_temp.expect(pg_temp.report_unit('before'), 'km', 'an existing report is km');
select pg_temp.expect(pg_temp.report_km('before'), 12::numeric, 'an existing report keeps its km');
select pg_temp.expect(pg_temp.shift_km('before'), 55::numeric, 'an existing shift keeps its km');

-- The conversion.
select pg_temp.expect(public.odometer_trip_km(84210, 84240, 'mi'), 48::numeric, '30 miles are 48 km');
select pg_temp.expect(public.odometer_trip_km(0, 50, 'mi'), 81::numeric, '50 miles (80.5) round up to 81 km');
select pg_temp.expect(public.odometer_trip_km(84300, 84355, 'mi'), 89::numeric, '55 miles are 89 km');
select pg_temp.expect(public.odometer_trip_km(100, 130.5, 'km'), 30.5, 'a km trip is not rounded');
select pg_temp.expect(public.odometer_trip_km(100, null, 'mi'), null::numeric, 'no trip without both readings');
do $$
begin
  begin
    update public.vehicles set odometer_unit = 'miles';
  exception when check_violation then
    raise notice 'ok: only km and mi are accepted';
    return;
  end;
  raise exception 'WRONG: an unknown unit was accepted';
end $$;

-- Reports: the Ford counts miles from here on.
update public.vehicles set odometer_unit = 'mi' where id = :ford;
select pg_temp.expect(pg_temp.report_unit('before'), 'km', 'changing the vehicle does not touch a finished report');
update public.event_responders set route = 'x' where id = 'before';
select pg_temp.expect(pg_temp.report_unit('before'), 'km', 'a later edit of a finished report keeps its unit');
select pg_temp.expect(pg_temp.report_km('before'), 12::numeric, 'a later edit of a finished report keeps its km');

insert into public.event_responders (id, responder_id, vehicle_plate, total_km) values ('small', :noa, '1234567', 45);
select pg_temp.expect(pg_temp.report_unit('small'), 'mi', 'an open report takes the unit of the vehicle, whatever the plate format');
update public.event_responders set odometer_start = 84210, odometer_end = 84240, status = 'done' where id = 'small';
select pg_temp.expect(pg_temp.report_km('small'), 48::numeric, 'a gap of 3 km after conversion is approved as 48');

insert into public.event_responders (id, responder_id, vehicle_plate, odometer_start, odometer_end, total_km, status)
values ('large', :noa, '12-345-67', 84210, 84240, 30, 'done');
select pg_temp.expect(pg_temp.report_km('large'), 30::numeric, 'a gap of 18 km waits for an admin');
update public.event_responders set total_km = 48 where id = 'large';
select pg_temp.expect(pg_temp.report_km('large'), 48::numeric, 'the website approves the gap with converted km');

insert into public.event_responders (id, responder_id, vehicle_plate, odometer_start, odometer_end, total_km, status)
values ('phone', :noa, '12-345-67', 84210, 84240, 20, 'done');
set request.headers = '{"x-client-info": "supabase-js-web/2.0.0"}';
update public.event_responders set total_km = 30 where id = 'phone';
select pg_temp.expect(pg_temp.report_km('phone'), 30::numeric, 'a lead who types 30 km on the website gets 30');
update public.event_responders set total_km = 20 where id = 'phone';
set request.headers = '{"x-client-info": "supabase-kt/3.1.4"}';
update public.event_responders set total_km = 30 where id = 'phone';
select pg_temp.expect(pg_temp.report_km('phone'), 48::numeric, 'the Android app approves the gap with raw miles and 48 km is saved');

insert into public.event_responders (id, responder_id, vehicle_plate, odometer_start, odometer_end, status)
values ('late lead', :noa, '12-345-67', 84210, 84240, 'done');
update public.event_responders set total_km = 30 where id = 'late lead';
select pg_temp.expect(pg_temp.report_km('late lead'), 30::numeric, 'the first km a lead enters is not taken for miles');
reset request.headers;

insert into public.event_responders (id, responder_id, vehicle_plate, total_km, odometer_unit)
values ('forged', :noa, '765-43-210', 45, 'mi');
select pg_temp.expect(pg_temp.report_unit('forged'), 'km', 'a unit sent by a client is ignored on insert');
update public.event_responders set odometer_unit = 'mi' where id = 'forged';
select pg_temp.expect(pg_temp.report_unit('forged'), 'km', 'a unit sent by a client is ignored on update');
update public.event_responders set odometer_unit = 'km' where id = 'small';
select pg_temp.expect(pg_temp.report_unit('small'), 'mi', 'a client cannot change the unit of a finished report');

insert into public.event_responders (id, responder_id, vehicle_plate) values ('other person', :dan, '12-345-67');
select pg_temp.expect(pg_temp.report_unit('other person'), 'km', 'another person''s vehicle with the same plate does not count');
insert into public.event_responders (id, responder_id) values ('no vehicle', :noa);
select pg_temp.expect(pg_temp.report_unit('no vehicle'), 'km', 'a report without a vehicle is km');

-- A finished report moves to another vehicle, then back.
update public.event_responders set vehicle_plate = '765-43-210' where id = 'small';
select pg_temp.expect(pg_temp.report_unit('small'), 'km', 'a new plate on a finished report brings its own unit');
insert into public.event_responders (id, responder_id, vehicle_plate, odometer_start, odometer_end, total_km, status)
values ('plate', :noa, '765-43-210', 0, 30, 40, 'done');
update public.event_responders set vehicle_plate = '12-345-67' where id = 'plate';
select pg_temp.expect(pg_temp.report_km('plate'), 48::numeric, 'a changed plate alone checks the gap again');

-- The unit was wrong when the report was finished: fix the vehicle, reopen, finish again.
update public.event_responders set status = 'in_progress' where id = 'before';
select pg_temp.expect(pg_temp.report_unit('before'), 'mi', 'a reopened report takes the vehicle''s current unit');

-- The vehicle goes away while the report is open.
insert into public.event_responders (id, responder_id, vehicle_plate) values ('removed', :dan, '55-555-55');
insert into public.vehicles (user_id, plate_number, odometer_unit) values (:dan, '55-555-55', 'mi');
update public.event_responders set route = 'x' where id = 'removed';
delete from public.vehicles where user_id = :dan;
update public.event_responders set route = 'y' where id = 'removed';
select pg_temp.expect(pg_temp.report_unit('removed'), 'mi', 'readings keep their unit when the vehicle is removed');

-- A km vehicle works as before.
insert into public.event_responders (id, responder_id, vehicle_plate, odometer_start, odometer_end, total_km, status) values
  ('km 9', :noa, '765-43-210', 0, 109, 100, 'done'),
  ('km 10', :noa, '765-43-210', 0, 110, 100, 'done'),
  ('km lower', :noa, '765-43-210', 0, 95, 100, 'done');
select pg_temp.expect(pg_temp.report_km('km 9'), 109::numeric, 'km vehicle: a gap of 9 is approved');
select pg_temp.expect(pg_temp.report_km('km 10'), 100::numeric, 'km vehicle: a gap of 10 waits');
select pg_temp.expect(pg_temp.report_km('km lower'), 100::numeric, 'km vehicle: km are never lowered');

-- Shifts.
select pg_temp.expect(pg_temp.shift_unit('before'), 'km', 'an existing shift is km');
update public.shifts set notes = 'x' where id = 'before';
select pg_temp.expect(pg_temp.shift_km('before'), 55::numeric, 'a later edit of an old shift keeps its km');

insert into public.shifts (id, vehicle_type, personal_vehicle_id) values ('private', 'personal', :ford);
update public.shifts set odometer_start = 84300, odometer_end = 84355, total_km = 55 where id = 'private';
select pg_temp.expect(pg_temp.shift_km('private'), 89::numeric, 'a total the phone sent raw is saved as 89 km');
update public.shifts set odometer_unit = 'km' where id = 'private';
select pg_temp.expect(pg_temp.shift_unit('private'), 'mi', 'a unit sent by a client is ignored on a shift');
update public.vehicles set odometer_unit = 'km' where id = :ford;
update public.shifts set notes = 'x' where id = 'private';
select pg_temp.expect(pg_temp.shift_km('private'), 89::numeric, 'changing the vehicle does not touch a documented shift');

set unitcheck.role = 'shift_lead';
update public.shifts set notes = 'y', total_km = 55 where id = 'private';
select pg_temp.expect(pg_temp.shift_km('private'), 89::numeric, 'a lead''s phone save that repeats the raw total is not refused');
do $$
begin
  begin
    update public.shifts set odometer_end = 84400, total_km = 100 where id = 'private';
  exception when raise_exception then
    raise notice 'ok: a lead still cannot change private-car km';
    return;
  end;
  raise exception 'WRONG: a lead changed private-car km';
end $$;
set unitcheck.role = 'admin';

update public.shifts set odometer_start = null, odometer_end = null, total_km = null where id = 'private';
select pg_temp.expect(pg_temp.shift_unit('private'), 'km', 'cleared readings let the shift take the current unit');
select pg_temp.expect(pg_temp.shift_km('private'), null::numeric, 'cleared readings clear the total');

update public.vehicles set odometer_unit = 'mi' where id = :ford;
update public.shifts set odometer_start = 0, odometer_end = 50, total_km = 50 where id = 'private';
update public.shifts set vehicle_type = 'patrol_north', personal_vehicle_id = null where id = 'private';
select pg_temp.expect(pg_temp.shift_unit('private'), 'km', 'a patrol car is always km');
select pg_temp.expect(pg_temp.shift_km('private'), 50::numeric, 'the total follows when the shift leaves the miles car');
insert into public.shifts (id, vehicle_type, odometer_start, odometer_end, total_km, odometer_unit)
values ('patrol', 'patrol_center', 10, 40, 30, 'mi');
select pg_temp.expect(pg_temp.shift_km('patrol'), 30::numeric, 'a patrol shift saves km as before');

-- Deleting an account clears the car of its shifts and keeps the shifts.
insert into public.shifts (id, vehicle_type, personal_vehicle_id, odometer_start, odometer_end, total_km)
values ('deleted owner', 'personal', :ford, 84300, 84355, 55);
update public.shifts set personal_vehicle_id = null where id = 'deleted owner';
select pg_temp.expect(pg_temp.shift_unit('deleted owner'), 'mi', 'a shift keeps its unit when its car is cleared');
select pg_temp.expect(pg_temp.shift_km('deleted owner'), 89::numeric, 'a shift keeps its km when its car is cleared');

-- An old shift with a total but only one reading.
insert into public.shifts (id, vehicle_type, personal_vehicle_id, odometer_start, total_km)
values ('one reading', 'personal', :mazda, 100, 40);
update public.vehicles set odometer_unit = 'mi' where id = :mazda;
update public.shifts set notes = 'x' where id = 'one reading';
select pg_temp.expect(pg_temp.shift_km('one reading'), 40::numeric, 'a total without both readings is not erased');

-- A report that was km when finished, reopened after the vehicle was corrected to miles.
update public.event_responders set status = 'done' where id = 'before';
select pg_temp.expect(pg_temp.report_km('before'), 12::numeric, 'a reopened report is compared in km converted from miles (48), so a gap of 36 waits');

-- Moving a report to another person looks up that person's vehicle.
update public.event_responders set responder_id = :dan where id = 'forged';
select pg_temp.expect(pg_temp.report_unit('forged'), 'km', 'a report moved to someone without that vehicle is km');

-- A car that was km when the shift was documented and is miles now.
insert into public.vehicles (id, user_id, plate_number) values ('cccccccc-cccc-cccc-cccc-cccccccccccc', :dan, '88-888-88');
insert into public.shifts (id, vehicle_type, personal_vehicle_id, odometer_start, odometer_end, total_km)
values ('corrected', 'personal', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 100, 155, 55);
update public.vehicles set odometer_unit = 'mi' where user_id = :dan;
update public.shifts set odometer_end = null, total_km = null where id = 'corrected';
select pg_temp.expect(pg_temp.shift_unit('corrected'), 'km', 'the reading that stays keeps the unit of the shift');
update public.shifts set odometer_end = 160, total_km = 60 where id = 'corrected';
select pg_temp.expect(pg_temp.shift_unit('corrected'), 'mi', 'half a shift takes the current unit of the car');

-- A form that still thought the car was miles.
update public.vehicles set odometer_unit = 'km' where user_id = :dan;
insert into public.shifts (id, vehicle_type, personal_vehicle_id, odometer_start, odometer_end, total_km)
values ('stale form', 'personal', 'cccccccc-cccc-cccc-cccc-cccccccccccc', 100, 130, 48);
select pg_temp.expect(pg_temp.shift_km('stale form'), 30::numeric, 'a private-car total always matches its readings');
