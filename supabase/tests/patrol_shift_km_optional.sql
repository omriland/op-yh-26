-- Checks for 20261224150000_patrol_shift_km_optional.sql.
--
-- For a throwaway local Postgres only, never for the Supabase project. It builds a small
-- stand-in schema, loads the real status migration and then this one, and checks the
-- behaviour. Run from the repository root:
--
--   createdb km_check && psql -v ON_ERROR_STOP=1 -d km_check -f supabase/tests/patrol_shift_km_optional.sql
--
-- Each check raises an exception when the behaviour is wrong and prints a notice when it is right.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create type public.shift_status as enum ('draft', 'in_progress', 'closed');
create type public.shift_vehicle_type as enum ('patrol_north', 'patrol_center', 'personal');
create type public.event_status as enum ('draft', 'in_progress', 'partial', 'done');

create table public.shifts (
  id int primary key,
  uid uuid unique not null default gen_random_uuid(),
  status public.shift_status not null default 'in_progress',
  vehicle_type public.shift_vehicle_type not null,
  odometer_start numeric,
  odometer_end numeric
);
-- The functions take a uuid id, so the readable number lives next to it.
alter table public.shifts drop constraint shifts_pkey;
alter table public.shifts rename column id to number;
alter table public.shifts rename column uid to id;

create table public.events (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid references public.shifts (id),
  origin text not null default 'shift',
  status public.event_status not null default 'in_progress',
  police_event_id text,
  treatment_detail text,
  treatment_notes text,
  road_id uuid,
  location text
);
create table public.event_treated_vehicles (
  event_id uuid not null references public.events (id) on delete cascade,
  quantity int
);

create function pg_temp.expect_status(p_number int, p_expected text, p_what text) returns void
language plpgsql as $$
declare
  v_status text;
begin
  select status::text into v_status from public.shifts where number = p_number;
  if v_status is distinct from p_expected then
    raise exception 'WRONG: % (expected %, got %)', p_what, p_expected, v_status;
  end if;
  raise notice 'ok: %', p_what;
end $$;

create function pg_temp.add_event(p_number int, p_status public.event_status) returns void
language sql as $$
  insert into public.events (shift_id, status) select id, p_status from public.shifts where number = p_number;
$$;

\i supabase/migrations/20260824073000_shift_status_explicit.sql

-- Saved before the change: the old rule leaves it partly logged.
insert into public.shifts (number, vehicle_type) values (1, 'patrol_north'), (2, 'personal'), (3, 'patrol_center');
select pg_temp.add_event(1, 'done'), pg_temp.add_event(2, 'done');
select pg_temp.expect_status(1, 'draft', 'old rule: a patrol shift without km is partly logged');

\i supabase/migrations/20261224150000_patrol_shift_km_optional.sql
\i supabase/migrations/20261224150000_patrol_shift_km_optional.sql

select pg_temp.expect_status(1, 'closed', 'an existing patrol shift that meets the rule closes');
select pg_temp.expect_status(2, 'draft', 'an existing private-car shift stays partly logged');
select pg_temp.expect_status(3, 'in_progress', 'an existing patrol shift without events stays waiting');

insert into public.shifts (number, vehicle_type) values (4, 'patrol_center');
select pg_temp.expect_status(4, 'in_progress', 'a new patrol shift without events is waiting');
insert into public.events (shift_id, origin, status) select id, 'manual', 'done' from public.shifts where number = 4;
select pg_temp.expect_status(4, 'in_progress', 'an event that was not opened in the shift does not count');
select pg_temp.add_event(4, 'done');
select pg_temp.expect_status(4, 'closed', 'it closes when its only event is done');
select pg_temp.add_event(4, 'in_progress');
select pg_temp.expect_status(4, 'draft', 'a new open event takes it back to partly logged');
update public.events set status = 'done';
update public.shifts set odometer_start = 100 where number = 4;
select pg_temp.expect_status(4, 'closed', 'one reading alone does not reopen it');

update public.shifts set vehicle_type = 'personal' where number = 4;
select pg_temp.expect_status(4, 'draft', 'changing it to a private car asks for km again');
update public.shifts set odometer_end = 140 where number = 4;
select pg_temp.expect_status(4, 'closed', 'a private car closes with both readings');
update public.shifts set odometer_start = null, odometer_end = null, vehicle_type = 'patrol_north' where number = 4;
select pg_temp.expect_status(4, 'closed', 'changing it to a patrol car closes it without km');
delete from public.events where shift_id = (select id from public.shifts where number = 4);
select pg_temp.expect_status(4, 'in_progress', 'with its events deleted it waits again');
update public.shifts set odometer_start = 100 where number = 4;
select pg_temp.expect_status(4, 'draft', 'without events one reading is not enough');
update public.shifts set odometer_end = 140 where number = 4;
select pg_temp.expect_status(4, 'closed', 'without events both readings close it');
