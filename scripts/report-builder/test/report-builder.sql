-- Reports in chat (20261229090000_report_builder.sql, 20261229100000_faster_report_reading.sql): the numbers are right and only managers
-- and the people they chose see a report. LOCAL database only, everything is rolled back:
--   scripts/app-review-demo/test/run-local-db.sh scripts/report-builder/test/report-builder.sql

\set QUIET on
\o /dev/null
set client_min_messages = notice;
begin;

create or replace function public.prelaunch_launch_at()
returns timestamptz language sql stable as $$ select timestamptz '2000-01-01 00:00:00+00' $$;

create function pg_temp.ok(p_ok boolean, p_label text) returns void language plpgsql as $$
declare
  n int := coalesce(nullif(current_setting('test.n', true), ''), '0')::int + 1;
begin
  perform set_config('test.n', n::text, false);
  if p_ok is true then
    raise notice 'ok % - %', n, p_label;
  else
    perform set_config('test.failed',
      (coalesce(nullif(current_setting('test.failed', true), ''), '0')::int + 1)::text, false);
    raise warning 'not ok % - %', n, p_label;
  end if;
end
$$;

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- The error code a statement stops with, or 'none'.
create function pg_temp.error_of(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'none';
exception when others then
  return sqlstate;
end
$$;

-- One query over November 2026.
create function pg_temp.ask(p_query jsonb) returns jsonb language sql as $$
  select public.report_compute(jsonb_build_array(
    '{"id":"q","from":"2026-11-01","to":"2026-11-30","filters":[]}'::jsonb || p_query)) -> 'answers' -> 'q' -> 'cells'
$$;
create function pg_temp.cell(p_cells jsonb, p_measure text, p_key text default '', p_part text default '') returns numeric language sql as $$
  select coalesce(sum((c ->> 3)::numeric), 0) from jsonb_array_elements(p_cells) as c
  where c ->> 0 = p_key and c ->> 1 = p_part and c ->> 2 = p_measure
$$;
create function pg_temp.total(p_cells jsonb, p_measure text) returns numeric language sql as $$
  select coalesce(sum((c ->> 3)::numeric), 0) from jsonb_array_elements(p_cells) as c where c ->> 2 = p_measure
$$;
create function pg_temp.records(p_query jsonb, p_source text, p_measure text, p_key text default null, p_part text default null)
returns jsonb language sql as $$
  select public.report_records('{"from":"2026-11-01","to":"2026-11-30","filters":[]}'::jsonb || p_query, p_source, p_measure, p_key, p_part, 1000)
$$;

-- ---------------------------------------------------------------------------
-- Fixtures: A and B managers · L1 L2 אחמ״שים · R1 R2 volunteers · 300 events, 20 shifts
-- ---------------------------------------------------------------------------

create function pg_temp.person(n int) returns uuid language sql immutable as $$
  select ('a0000000-0000-4000-8000-00000000000' || n)::uuid
$$;
insert into auth.users (id, email, raw_user_meta_data)
select pg_temp.person(n), 'p' || n || '@test.local', jsonb_build_object('full_name', name, 'callsign', 'T90' || n)
from (values (1, 'מנהלת ראשונה'), (2, 'מנהל שני'), (3, 'רונית שקד'), (4, 'אבי שרון'), (5, 'רון לוי'), (6, 'דנה ברק')) as x(n, name);
insert into public.user_roles (user_id, role) values
  (pg_temp.person(1), 'admin'), (pg_temp.person(2), 'admin'), (pg_temp.person(3), 'shift_lead'),
  (pg_temp.person(4), 'shift_lead'), (pg_temp.person(5), 'responder'), (pg_temp.person(6), 'responder')
on conflict do nothing;

insert into public.event_types (name) values ('תאונה'), ('תקוע') on conflict do nothing;
insert into public.districts (name) values ('צפון'), ('דרום') on conflict do nothing;
insert into public.roads (name) values ('כביש 4'), ('כביש 40') on conflict do nothing;
insert into public.vehicle_kinds (name) values ('פרטי'), ('אופנוע') on conflict do nothing;

set local session_replication_role = replica;

insert into public.shifts (id, shift_date, starts_at, ends_at, shift_lead_id, vehicle_type, shift_kind, total_km, status)
select ('5f000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, date '2026-11-01' + n,
  case when n > 4 then (date '2026-11-01' + n + time '15:00') at time zone 'Asia/Jerusalem' end,
  case when n > 4 then (date '2026-11-01' + n + time '21:00') at time zone 'Asia/Jerusalem' end,
  pg_temp.person(3 + n % 2), (case when n % 3 = 0 then 'personal' else 'patrol_north' end)::public.shift_vehicle_type,
  'midday', 10 * n, 'closed'
from generate_series(1, 20) as n;
insert into public.shift_responders (shift_id, responder_id) select id, pg_temp.person(5) from public.shifts where shift_date >= '2026-11-01';

insert into public.events (id, police_event_id, event_date, started_at, ended_at, shift_lead_id, event_type_id, district_id, road_id, status, is_cancelled, origin, shift_id)
select ('e0000000-0000-4000-8000-000000000' || lpad(n::text, 3, '0'))::uuid, (7000 + n)::text, day,
  case when not is_shift then day + make_interval(hours => (n * 7) % 24, mins => 30) end,
  case when not is_shift and n % 11 <> 0 then day + make_interval(hours => (n * 7) % 24, mins => 30 + n % 90 + 10) end,
  pg_temp.person(3 + n % 2),
  (select id from public.event_types where name = case when n % 3 = 0 then 'תקוע' else 'תאונה' end),
  case when n % 10 <> 0 then (select id from public.districts where name = case when n % 5 < 2 then 'צפון' else 'דרום' end) end,
  (select id from public.roads where name = case when n % 4 = 0 then 'כביש 4' else 'כביש 40' end),
  (case when n % 9 = 0 then 'in_progress' else 'done' end)::public.event_status, n % 13 = 0,
  (case when is_shift then 'shift' else 'manual' end)::public.event_origin,
  case when is_shift then ('5f000000-0000-4000-8000-0000000000' || lpad((1 + n % 20)::text, 2, '0'))::uuid end
from (select n, date '2026-10-30' + n / 10 as day, n % 8 = 0 as is_shift from generate_series(1, 300) as n) as x;
-- The same police event opened by an אחמ״ש and again from a shift: one event for every count.
insert into public.events (id, police_event_id, event_date, shift_lead_id, status, origin, shift_id)
values ('e0000000-0000-4000-8000-000000000999', '7101', (select event_date from public.events where police_event_id = '7101'),
  pg_temp.person(4), 'done', 'shift', '5f000000-0000-4000-8000-000000000003');

insert into public.event_responders (event_id, responder_id, total_km, status, frozen_over_60km)
select e.id, pg_temp.person(5), 10 + (row_number() over (order by e.id)) % 7, 'done', e.police_event_id like '%5'
from public.events e where e.id::text like 'e0000000%';
insert into public.event_responders (event_id, responder_id, total_km, status)
select e.id, pg_temp.person(6), 100, 'done' from public.events e where e.id::text like 'e0000000%' and e.police_event_id::int % 6 = 0;
insert into public.event_responders (event_id, responder_id, total_km, status)
select e.id, pg_temp.person(4), 3, 'done' from public.events e
where e.id::text like 'e0000000%' and e.police_event_id::int % 7 = 0 and e.shift_lead_id <> pg_temp.person(4);
insert into public.event_treated_vehicles (event_responder_id, vehicle_kind_id, quantity)
select er.id, (select id from public.vehicle_kinds where name = 'פרטי'), 2 from public.event_responders er
join public.events e on e.id = er.event_id where er.responder_id = pg_temp.person(5) and e.id::text like 'e0000000%';
insert into public.event_treated_vehicles (event_id, vehicle_kind_id, quantity)
select e.id, (select id from public.vehicle_kinds where name = 'אופנוע'), 1 from public.events e where e.id::text like 'e0000000%' and e.origin = 'shift';
insert into public.event_treated_plates (event_responder_id, plate_number, plate_type)
select er.id, '1234567' || right(e.police_event_id, 1), 'yellow' from public.event_responders er
join public.events e on e.id = er.event_id where er.responder_id = pg_temp.person(5) and e.police_event_id like '%5' and e.id::text like 'e0000000%';
insert into public.event_media (event_id, uploaded_by, taken_when, storage_path, mime_type, byte_size)
select e.id, pg_temp.person(5 + k % 2), (case when k = 1 then 'before_treatment' else 'during_after_treatment' end)::public.event_media_taken_when,
  e.id || '/' || k, case when k = 3 then 'video/mp4' else 'image/jpeg' end, 100
from public.events e cross join generate_series(1, 3) as k
where e.id::text like 'e0000000%' and e.police_event_id::int % 2 = 1 and not e.is_cancelled;
insert into public.events (id, police_event_id, event_date, shift_lead_id, is_demo)
values ('de000000-0000-4000-8000-000000000001', '9999', date '2026-11-05', pg_temp.person(3), true);

set local session_replication_role = origin;
-- On tables this small Postgres picks nested loops that take minutes in event_counting_keys.
set local enable_nestloop = off;
set local jit = off;

-- The shift's copy of event 7101 waits for its report, and three cars are known only by plate.
update public.events set status = 'in_progress' where id = 'e0000000-0000-4000-8000-000000000999';
insert into public.event_treated_plates (event_id, plate_number)
select 'e0000000-0000-4000-8000-000000000098', '700000' || k from generate_series(1, 6) as k;

-- Plain counts, to compare with. Written as postgres, without the report functions.
create temp table expected as
select
  count(distinct ek.event_key) as events,
  count(distinct ek.event_key) filter (where e.is_cancelled) as cancelled,
  count(distinct ek.event_key) filter (where not e.is_cancelled and e.status <> 'done') as open,
  count(distinct ek.event_key) filter (where e.origin = 'manual') as regular,
  count(distinct ek.event_key) filter (where e.origin = 'shift') as from_shift
from public.events e join public.event_counting_keys('2026-11-01', '2026-11-30') ek on ek.event_id = e.id
where e.event_date between '2026-11-01' and '2026-11-30' and not e.is_demo;
grant select on expected to authenticated;

-- ---------------------------------------------------------------------------
-- The numbers, as a manager
-- ---------------------------------------------------------------------------
set local role authenticated;
select pg_temp.act_as(pg_temp.person(1));

select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["events"]}'), 'events') = events and events = 281,
  'events: the total counts an event that was opened twice once, and no demo event') from expected;
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["cancelled","open"]}'), 'cancelled') = cancelled
  and pg_temp.cell(pg_temp.ask('{"measures":["cancelled","open"]}'), 'open') = open, 'cancelled and open events') from expected;

select pg_temp.ok(not exists (
    select 1
    from public.report_activity_summary('2026-11-01', '2026-11-30', x.old) as s
    cross join (select pg_temp.ask(jsonb_build_object('measures', '["events","event_km"]'::jsonb, 'by', x.new)) as cells) as a
    where s.event_count is distinct from pg_temp.cell(a.cells, 'events', case when x.new in ('lead', 'responder') then s.group_id::text else s.group_label end)
      or s.km_total is distinct from pg_temp.cell(a.cells, 'event_km', case when x.new in ('lead', 'responder') then s.group_id::text else s.group_label end)
  ), 'the same events and kilometres as the fixed activity report, by ' || x.new)
from (values ('shift_lead', 'lead'), ('responder', 'responder'), ('road', 'road'), ('district', 'district'), ('event_type', 'type')) as x(old, new);

select pg_temp.ok(
  pg_temp.total(pg_temp.ask(jsonb_build_object('measures', jsonb_build_array(m), 'by', d)), m) = pg_temp.cell(pg_temp.ask(jsonb_build_object('measures', jsonb_build_array(m))), m),
  m || ' by ' || d || ': the rows add up to the total')
from unnest(array['events', 'open', 'without_media', 'vehicles', 'event_km', 'shifts', 'shift_km', 'media', 'videos']) as m
cross join unnest(array['day', 'week', 'month', 'weekday', 'hour', 'part_of_day', 'lead', 'district', 'type', 'status', 'shift_kind', 'taken_when']) as d
where public.report_dimension_fits(d, public.report_measure_source(m));
select pg_temp.ok(pg_temp.total(pg_temp.ask('{"measures":["events"],"by":"district","split":"type"}'), 'events') = events,
  'a split table adds up to the total') from expected;

select pg_temp.ok(
  pg_temp.cell(pg_temp.ask('{"measures":["events","shifts","media"],"by":"lead"}'), m, pg_temp.person(4)::text)
    = pg_temp.cell(pg_temp.ask(jsonb_build_object('measures', jsonb_build_array(m), 'by', 'lead')), m, pg_temp.person(4)::text)
  and pg_temp.cell(pg_temp.ask('{"measures":["events","shifts","media"],"by":"lead"}'), m, pg_temp.person(4)::text) > 0,
  'a row that mixes events, shifts and media: ' || m || ' is the same as alone')
from unnest(array['events', 'shifts', 'media']) as m;
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["shifts","shift_hours","shift_km"]}'), 'shift_hours') = 16 * 6
  and pg_temp.cell(pg_temp.ask('{"measures":["shift_km"]}'), 'shift_km') = 2100, 'shift hours skip shifts without times, kilometres count all');
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["media"]}'), 'media')
  = pg_temp.cell(pg_temp.ask('{"measures":["photos"]}'), 'photos') + pg_temp.cell(pg_temp.ask('{"measures":["videos"]}'), 'videos'),
  'photos and videos make up the media');

select pg_temp.ok(pg_temp.cell(a.cells, 'vehicles', k.name) = (
    select sum(tv.quantity)
    from public.event_treated_vehicles tv
    left join public.event_responders er on er.id = tv.event_responder_id
    join public.events e on e.id = coalesce(tv.event_id, er.event_id)
    where tv.vehicle_kind_id = k.id and e.event_date between '2026-11-01' and '2026-11-30' and not e.is_demo
      and e.id <> 'e0000000-0000-4000-8000-000000000999')
  and pg_temp.cell(a.cells, 'vehicles', k.name) > 0
  and pg_temp.cell(pg_temp.ask(jsonb_build_object('measures', '["vehicles"]'::jsonb, 'filters',
    jsonb_build_array(jsonb_build_object('field', 'vehicle_kind', 'op', 'is', 'values', jsonb_build_array(k.name))))), 'vehicles') = pg_temp.cell(a.cells, 'vehicles', k.name),
  'vehicles of one kind are only that kind, as a row and as a condition: ' || k.name)
from (select pg_temp.ask('{"measures":["vehicles"],"by":"vehicle_kind"}') as cells) as a
cross join public.vehicle_kinds k where k.name in ('פרטי', 'אופנוע');
select pg_temp.ok(pg_temp.total(pg_temp.ask('{"measures":["vehicles"],"by":"vehicle_kind"}'), 'vehicles') = pg_temp.cell(pg_temp.ask('{"measures":["vehicles"]}'), 'vehicles')
  and pg_temp.cell(pg_temp.ask('{"measures":["vehicles"],"by":"vehicle_kind"}'), 'vehicles', '') > 0,
  'the kinds add up to all vehicles, with the ones known only by plate in a row of their own');
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["open"]}'), 'open')
  = pg_temp.cell(pg_temp.ask('{"measures":["events"],"filters":[{"field":"missing","op":"is","values":["documentation"]}]}'), 'events')
  and pg_temp.cell(pg_temp.ask('{"measures":["open"]}'), 'open') = pg_temp.cell(pg_temp.ask('{"measures":["events"],"by":"status"}'), 'events', 'open'),
  'waiting for a report: the same as a number, as a condition and as a row');

-- Conditions
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["events"],"filters":[{"field":"origin","op":"is","values":["shift"]}]}'), 'events') = from_shift
  and pg_temp.cell(pg_temp.ask('{"measures":["events"],"filters":[{"field":"origin","op":"is","values":["regular"]}]}'), 'events') = regular,
  'an event opened twice counts on each side when only that side is asked for') from expected;
select pg_temp.ok(
  pg_temp.cell(pg_temp.ask(jsonb_build_object('measures', '["media"]'::jsonb, 'filters', jsonb_build_array(f || '{"op":"is"}'))), 'media')
  + pg_temp.cell(pg_temp.ask(jsonb_build_object('measures', '["media"]'::jsonb, 'filters', jsonb_build_array(f || '{"op":"is_not"}'))), 'media')
  = pg_temp.cell(pg_temp.ask('{"measures":["media"]}'), 'media'), 'is and is_not make up the whole: ' || (f ->> 'field'))
from jsonb_array_elements('[{"field":"district","values":["צפון"]},{"field":"road","values":["4"]},{"field":"role","values":["responder"]},
  {"field":"weekday","values":["5","6"]},{"field":"lead","values":["רונית"]},{"field":"cancelled","values":["yes"]},{"field":"shift_kind","values":["midday"]}]') as f;
select pg_temp.ok(
  pg_temp.cell(pg_temp.ask(jsonb_build_object('measures', '["events"]'::jsonb, 'filters', jsonb_build_array(f || '{"op":"is"}'))), 'events')
  + pg_temp.cell(pg_temp.ask(jsonb_build_object('measures', '["events"]'::jsonb, 'filters', jsonb_build_array(f || '{"op":"is_not"}'))), 'events')
  = events, 'is and is_not make up all events, with one that was opened twice: ' || (f ->> 'field'))
from expected cross join jsonb_array_elements('[{"field":"district","values":["צפון","דרום"]},{"field":"road","values":["4"]},{"field":"lead","values":["רונית"]},
  {"field":"responder","values":["דנה"]},{"field":"type","values":["תאונה"]},{"field":"shift_kind","values":["midday"]}]') as f;
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["events"],"filters":[{"field":"hours","op":"is","values":["22:00","06:00"]},{"field":"weekday","op":"is","values":["5"]}]}'), 'events')
  = (select count(*) from public.events e where e.id::text like 'e0000000%' and e.event_date between '2026-11-01' and '2026-11-30' and e.origin = 'manual'
    and ((extract(dow from e.event_date) = 5 and e.started_at::time >= '22:00') or (extract(dow from e.event_date) = 6 and e.started_at::time <= '06:00'))),
  'Friday night ends on Saturday morning');
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["event_km"],"filters":[{"field":"person","op":"is","values":["דנה"]}]}'), 'event_km')
  = pg_temp.cell(pg_temp.ask('{"measures":["event_km"],"by":"responder"}'), 'event_km', pg_temp.person(6)::text),
  'the kilometres of a person, asked for in either way');
select pg_temp.ok(pg_temp.error_of(format('select pg_temp.ask(%L)', '{"measures":["events"],"filters":[{"field":"responder","op":"is_not","values":["דנה","דנהה"]}]}')) = 'P0002',
  'a name that fits nobody stops the query');
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["events"],"filters":[{"field":"road","op":"is","values":["4"]}]}'), 'events')
  = pg_temp.cell(pg_temp.ask('{"measures":["events"],"by":"road"}'), 'events', 'כביש 4'), 'road 4 is not road 40');
select pg_temp.ok(jsonb_array_length(pg_temp.ask('{"measures":["events"],"by":"responder","filters":[{"field":"responder","op":"is","values":["רון"]}]}')) = 1
  and pg_temp.total(pg_temp.ask('{"measures":["events"],"by":"lead","filters":[{"field":"lead","op":"is","values":["רון"]}]}'), 'events') = 0,
  'רון finds רון לוי and neither רונית nor שרון');
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["event_km"],"filters":[{"field":"responder","op":"is","values":["דנה"]}]}'), 'event_km')
  = pg_temp.cell(pg_temp.ask('{"measures":["event_km"],"by":"responder"}'), 'event_km', pg_temp.person(6)::text),
  'kilometres of one volunteer, not of everyone who was with them');
select pg_temp.ok(not pg_temp.ask('{"measures":["volunteers"],"by":"role","filters":[{"field":"role","op":"is","values":["shift_lead"]}]}')::text ~ '"responder"'
  and pg_temp.cell(pg_temp.ask('{"measures":["volunteers"],"filters":[{"field":"role","op":"is","values":["shift_lead"]}]}'), 'volunteers') = 1,
  'only אחמ״שים: no row and no count of the volunteers who were with them');
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["events"],"filters":[{"field":"hours","op":"is","values":["22:00","06:00"]}]}'), 'events')
  = (select sum((c ->> 3)::numeric) from jsonb_array_elements(pg_temp.ask('{"measures":["events"],"by":"hour"}')) as c where c ->> 0 in ('22', '23', '00', '01', '02', '03', '04', '05')),
  'a night runs past midnight');
select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["shifts"],"filters":[{"field":"district","op":"is","values":["צפון"]}]}'), 'shifts') = 20,
  'a condition that shifts do not have leaves them whole');

select pg_temp.ok(pg_temp.cell(pg_temp.ask('{"measures":["event_km"],"filters":[{"field":"responder","op":"is","values":["דנה"]},{"field":"responder","op":"is","values":["רון"]}]}'), 'event_km') > 0,
  'events of two people together show the kilometres of both');

-- The records behind a number
select pg_temp.ok((c ->> 3)::numeric = (select sum((r ->> 'km')::numeric) from jsonb_array_elements(pg_temp.records(x.q, 'events', 'event_km', c ->> 0, c ->> 1) -> 'records') as r),
  'the kilometres of the records add up to the number: ' || x.q::text || ' ' || c::text)
from (values ('{"measures":["event_km"],"by":"responder"}'::jsonb), ('{"measures":["event_km"],"by":"role"}'), ('{"measures":["event_km"],"by":"district","split":"role"}'),
  ('{"measures":["event_km"],"by":"district","filters":[{"field":"responder","op":"is","values":["דנה"]}]}')) as x(q)
cross join lateral jsonb_array_elements(pg_temp.ask(x.q)) as c;
select pg_temp.ok((c ->> 3)::numeric = (select sum((r ->> 'vehicles')::numeric) from jsonb_array_elements(pg_temp.records('{"by":"vehicle_kind"}', 'events', 'vehicles', c ->> 0) -> 'records') as r),
  'the vehicles of the records add up to the number of their kind: ' || c::text)
from jsonb_array_elements(pg_temp.ask('{"measures":["vehicles"],"by":"vehicle_kind"}')) as c;
select pg_temp.ok(not exists (
    select 1 from jsonb_array_elements(pg_temp.ask(x.q)) as c
    where c ->> 2 not in ('vehicles', 'event_km') and (c ->> 3)::int <> (pg_temp.records(x.q, x.source, c ->> 2, c ->> 0, c ->> 1) ->> 'total')::int
  ), 'every number opens as many records: ' || x.q::text)
from (values
  ('{"measures":["events","open","without_media","shift_events"],"by":"district"}'::jsonb, 'events'),
  ('{"measures":["events"],"by":"responder"}', 'events'),
  ('{"measures":["events"],"by":"vehicle_kind","split":"lead"}', 'events'),
  ('{"measures":["events"],"by":"hour","split":"type"}', 'events'),
  ('{"measures":["shifts"],"by":"shift_vehicle"}', 'shifts'),
  ('{"measures":["photos","videos"],"by":"role"}', 'media')
) as x(q, source);
select pg_temp.ok((pg_temp.records('{}', 'events', null) ->> 'total')::int = events, 'the whole list has every event once') from expected;
select pg_temp.ok(
  (select count(distinct r ->> 'id') from generate_series(0, 200, 100) as o
    cross join lateral jsonb_array_elements(public.report_records('{"from":"2026-11-01","to":"2026-11-30"}', 'events', null, null, null, 100, o) -> 'records') as r) = events,
  'pages of a list hold every record once') from expected;

-- What is not on the lists
select pg_temp.ok(pg_temp.error_of(format('select pg_temp.ask(%L)', q)) = '22023', 'refused: ' || q)
from unnest(array['{"measures":["salary"]}', '{"measures":["events"],"by":"phone"}', '{"measures":["shifts"],"by":"district"}',
  '{"measures":["events"],"by":"responder","split":"role"}', '{"measures":["events"],"filters":[{"field":"phone","op":"is","values":["1"]}]}',
  '{"measures":["events"],"filters":[{"field":"hours","op":"is","values":["22:00"]}]}', '{"measures":["events"],"from":"yesterday"}',
  '{"measures":["events"],"filters":{"a":1}}', '{"measures":["events"],"filters":"x"}']) as q;

select pg_temp.ok(pg_temp.error_of('select public.report_compute(''[{"id":"a","from":"2026-11-01","to":"2026-11-02","measures":["events"]},{"id":"a","from":"2026-11-01","to":"2026-11-02","measures":["media"]}]'')') = '22023',
  'refused: two queries with one id');

-- ---------------------------------------------------------------------------
-- Who sees what
-- ---------------------------------------------------------------------------
insert into public.saved_reports (title, data, page) values ('פרטי', '{}', '<p></p>'), ('נבחרים', '{}', '<p></p>');
insert into public.saved_reports (title, data, page, shared_with_all) values ('לכולם', '{}', '<p></p>', true);
insert into public.saved_report_shares (report_id, user_id) select id, pg_temp.person(4) from public.saved_reports where title = 'נבחרים';
select pg_temp.ok((select count(*) from public.saved_reports) = 3, 'a manager sees their own reports');
select pg_temp.ok(pg_temp.error_of('insert into public.saved_reports (owner_id, title, data, page) values (pg_temp.person(2), ''x'', ''{}'', ''x'')') = '42501',
  'nobody saves a report in the name of another');

select pg_temp.act_as(pg_temp.person(2));
select pg_temp.ok((select array_agg(title) from public.saved_reports) = array['לכולם'], 'another manager sees only what was shared');
select pg_temp.ok(pg_temp.error_of('insert into public.saved_report_shares (report_id, user_id) select id, pg_temp.person(3) from public.saved_reports') = '42501',
  'a receiver cannot share a report on');
update public.saved_reports set title = 'שונה';
delete from public.saved_reports;
select pg_temp.ok((select array_agg(title) from public.saved_reports) = array['לכולם'], 'a receiver cannot change or delete a report');

select pg_temp.act_as(pg_temp.person(4));
select pg_temp.ok((select count(*) from public.saved_reports) = 0 and (select count(*) from public.saved_report_shares) = 0,
  'an אחמ״ש sees no report, even one that was shared with them');
select pg_temp.ok(pg_temp.error_of('select pg_temp.ask(''{"measures":["events"]}'')') = '42501'
  and pg_temp.error_of('select pg_temp.records(''{}'', ''events'', null)') = '42501', 'an אחמ״ש is refused numbers and records');
select pg_temp.ok(pg_temp.error_of('insert into public.saved_reports (title, data, page) values (''x'', ''{}'', ''x'')') = '42501', 'an אחמ״ש cannot save a report');

reset role;
insert into public.user_roles (user_id, role) values (pg_temp.person(4), 'admin');
set local role authenticated;
select pg_temp.ok((select array_agg(title order by title) from public.saved_reports) = array['לכולם', 'נבחרים'], 'the same person as a manager sees both');
reset role;
delete from public.user_roles where user_id = pg_temp.person(4) and role = 'admin';
set local role authenticated;
select pg_temp.ok((select count(*) from public.saved_reports) = 0, 'and loses them when they stop being a manager');

reset role;
delete from public.user_roles where user_id = pg_temp.person(1) and role = 'admin';
set local role authenticated;
select pg_temp.act_as(pg_temp.person(2));
delete from public.saved_reports;
select pg_temp.ok((select count(*) from public.saved_reports) = 0, 'a manager can remove a shared report whose owner is no longer a manager');
select pg_temp.ok(pg_temp.error_of('select 1 from public.report_chat_log') = '42501', 'the log of the chat is only for the server');

reset role;
delete from public.user_roles where user_id = pg_temp.person(2);
set local session_replication_role = replica;
insert into public.user_roles (user_id, role) values (pg_temp.person(2), 'super_admin');
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.ok((select role from public.report_people_roles() where user_id = pg_temp.person(3)) = 'shift_lead', 'who is only a super admin sees the roles of others');
select pg_temp.act_as(pg_temp.person(5));
select pg_temp.ok((select count(*) from public.report_people_roles()) = 0, 'a volunteer gets no roles');
select pg_temp.ok((select count(*) from public.report_treated_vehicles('2026-11-01', '2026-11-30')) = 0
  and (select count(*) from public.report_treated_plates('2026-11-01', '2026-11-30')) = 0, 'a volunteer gets no vehicles');
select pg_temp.act_as(pg_temp.person(2));
select pg_temp.ok((select count(*) from public.report_treated_vehicles('2026-11-01', '2026-11-30')) > 0
  and (select count(*) from public.report_treated_plates('2026-11-01', '2026-11-30')) > 0, 'a manager gets the vehicles');
reset role;
create temp table demo_event as select event_id from public.report_treated_vehicles('2026-11-01', '2026-11-30') limit 1;
grant select on demo_event to authenticated;
set local session_replication_role = replica;
update public.events set is_demo = true where id = (select event_id from demo_event);
set local session_replication_role = origin;
set local role authenticated;
select pg_temp.ok((select count(*) from public.report_treated_vehicles('2026-11-01', '2026-11-30') v join demo_event using (event_id)) = 0
  and (select count(*) from public.report_treated_vehicles('2026-11-01', '2026-11-30')) > 0, 'a manager gets no vehicles of the demo account');

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.ok(pg_temp.error_of('select public.report_compute(''[]'')') = '42501' and pg_temp.error_of('select 1 from public.saved_reports') = '42501',
  'without signing in nothing opens');
reset role;

do $$
begin
  if coalesce(nullif(current_setting('test.failed', true), ''), '0')::int > 0 then
    raise exception '% of % checks failed', current_setting('test.failed'), current_setting('test.n');
  end if;
  raise notice 'all % checks passed', current_setting('test.n');
end
$$;

rollback;
