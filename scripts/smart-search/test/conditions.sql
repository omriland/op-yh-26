-- Conditions in app_search (20261225160000_search_conditions.sql): each field finds the
-- right events, combines with the others, turns around with is_not, and never shows an
-- event the caller could not open. LOCAL database only:
--   scripts/app-review-demo/test/run-local-db.sh scripts/smart-search/test/conditions.sql

\set QUIET on
\o /dev/null
set client_min_messages = notice;
begin;

create or replace function public.prelaunch_launch_at()
returns timestamptz language sql stable as $$ select timestamptz '2000-01-01 00:00:00+00' $$;

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- The place names app_search finds for these conditions, in order, so a failure says what came back.
create function pg_temp.places(p_conditions jsonb, p_more jsonb default '{}') returns text language sql as $$
  select coalesce(string_agg(ev.location, ' ' order by ev.location), '')
  from jsonb_array_elements(
    public.app_search(jsonb_build_object('entity', 'events', 'conditions', p_conditions) || p_more) -> 'events') as found
  join public.events ev on ev.id = (found ->> 'id')::uuid
$$;

create function pg_temp.expect(p_label text, p_expected text, p_conditions jsonb, p_more jsonb default '{}')
returns void language plpgsql as $$
declare
  n int := coalesce(nullif(current_setting('test.n', true), ''), '0')::int + 1;
  v_found text := pg_temp.places(p_conditions, p_more);
begin
  perform set_config('test.n', n::text, false);
  if v_found = p_expected then
    raise notice 'ok % - %', n, p_label;
  else
    perform set_config('test.failed',
      (coalesce(nullif(current_setting('test.failed', true), ''), '0')::int + 1)::text, false);
    raise warning 'not ok % - %: expected [%], found [%]', n, p_label, p_expected, v_found;
  end if;
end
$$;

-- M admin who also volunteers · T lead מוטי · L lead רונית · Y volunteer יוסי (has a car) · N volunteer with no car
insert into auth.users (id, email, raw_user_meta_data) values
  ('aa000000-0000-4000-8000-000000000001', 'm@test.local', '{"full_name":"מיכל מנהלת","callsign":"C1"}'),
  ('aa000000-0000-4000-8000-000000000002', 't@test.local', '{"full_name":"מוטי ראשון","callsign":"C2"}'),
  ('aa000000-0000-4000-8000-000000000003', 'l@test.local', '{"full_name":"רונית שנייה","callsign":"C3"}'),
  ('aa000000-0000-4000-8000-000000000004', 'y@test.local', '{"full_name":"יוסי שלישי","callsign":"C4"}'),
  ('aa000000-0000-4000-8000-000000000005', 'n@test.local', '{"full_name":"נועה רביעית","callsign":"C5"}');
insert into public.user_roles (user_id, role) values
  ('aa000000-0000-4000-8000-000000000001', 'admin'),
  ('aa000000-0000-4000-8000-000000000001', 'responder'),
  ('aa000000-0000-4000-8000-000000000002', 'shift_lead'),
  ('aa000000-0000-4000-8000-000000000003', 'shift_lead'),
  ('aa000000-0000-4000-8000-000000000004', 'responder'),
  ('aa000000-0000-4000-8000-000000000005', 'responder');

set local session_replication_role = replica;
delete from public.vehicles where user_id::text like 'aa000000-%';
insert into public.vehicles (user_id, plate_number, model) values ('aa000000-0000-4000-8000-000000000004', '11-222-33', 'בדיקה');

insert into public.event_types (id, name) values
  ('ab000000-0000-4000-8000-000000000001', 'בדיקה תאונה'), ('ab000000-0000-4000-8000-000000000002', 'בדיקה תקוע');
insert into public.vehicle_kinds (id, name) values
  ('ac000000-0000-4000-8000-000000000001', 'בדיקה משא קל'),
  ('ac000000-0000-4000-8000-000000000002', 'בדיקה משא בינוני'),
  ('ac000000-0000-4000-8000-000000000003', 'בדיקה משא כבד');
insert into public.shifts (id, shift_date, shift_lead_id, vehicle_type) values
  ('ad000000-0000-4000-8000-000000000001', date '2026-11-06', 'aa000000-0000-4000-8000-000000000002', 'patrol_center');

-- א: M volunteers, מוטי leads, Friday 23:30, light truck, all reported
-- ב: M volunteers, רונית leads, Friday 10:00, heavy truck
-- ג: יוסי volunteers without ק״מ, מוטי leads, Saturday 03:00, two vehicles
-- ד: נועה volunteers without ק״מ and has no car, רונית leads with מוטי second, 120 ק״מ for M
-- ה: born from a shift, no photos, no ק״מ
-- ו: cancelled, מוטי leads · ז: nobody on it, no number, no hours
insert into public.events (id, shift_lead_id, police_event_id, event_type_id, location, status, event_date, started_at, ended_at, origin, shift_id, is_cancelled, treatment_notes) values
  ('ae000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000002', '1', 'ab000000-0000-4000-8000-000000000001', 'א', 'done', '2026-11-06', '2026-11-06 23:30', '2026-11-07 00:30', 'manual', null, false, 'הוזעק גרר'),
  ('ae000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-000000000003', '2', 'ab000000-0000-4000-8000-000000000002', 'ב', 'done', '2026-11-06', '2026-11-06 10:00', '2026-11-06 11:00', 'manual', null, false, null),
  ('ae000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000002', '3', 'ab000000-0000-4000-8000-000000000001', 'ג', 'partial', '2026-11-07', '2026-11-07 03:00', '2026-11-07 04:00', 'manual', null, false, null),
  ('ae000000-0000-4000-8000-000000000004', 'aa000000-0000-4000-8000-000000000003', '4', 'ab000000-0000-4000-8000-000000000001', 'ד', 'done', '2026-11-05', '2026-11-05 12:00', '2026-11-05 13:00', 'manual', null, false, null),
  ('ae000000-0000-4000-8000-000000000005', 'aa000000-0000-4000-8000-000000000002', '5', 'ab000000-0000-4000-8000-000000000001', 'ה', 'done', '2026-11-06', null, null, 'shift', 'ad000000-0000-4000-8000-000000000001', false, null),
  ('ae000000-0000-4000-8000-000000000006', 'aa000000-0000-4000-8000-000000000002', '6', 'ab000000-0000-4000-8000-000000000001', 'ו', 'done', '2026-11-05', '2026-11-05 12:00', '2026-11-05 13:00', 'manual', null, true, null),
  ('ae000000-0000-4000-8000-000000000007', 'aa000000-0000-4000-8000-000000000003', null, null, 'ז', 'draft', '2026-11-04', null, null, 'manual', null, false, null);
insert into public.event_secondary_leads (event_id, user_id) values
  ('ae000000-0000-4000-8000-000000000004', 'aa000000-0000-4000-8000-000000000002');
insert into public.event_responders (id, event_id, responder_id, total_km) values
  ('af000000-0000-4000-8000-000000000001', 'ae000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000001', 20),
  ('af000000-0000-4000-8000-000000000002', 'ae000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-000000000001', 30),
  ('af000000-0000-4000-8000-000000000003', 'ae000000-0000-4000-8000-000000000003', 'aa000000-0000-4000-8000-000000000004', null),
  ('af000000-0000-4000-8000-000000000004', 'ae000000-0000-4000-8000-000000000004', 'aa000000-0000-4000-8000-000000000005', null),
  ('af000000-0000-4000-8000-000000000005', 'ae000000-0000-4000-8000-000000000004', 'aa000000-0000-4000-8000-000000000001', 120),
  ('af000000-0000-4000-8000-000000000006', 'ae000000-0000-4000-8000-000000000005', 'aa000000-0000-4000-8000-000000000004', null);
insert into public.event_treated_vehicles (event_responder_id, event_id, vehicle_kind_id, quantity) values
  ('af000000-0000-4000-8000-000000000001', null, 'ac000000-0000-4000-8000-000000000001', 1),
  ('af000000-0000-4000-8000-000000000002', null, 'ac000000-0000-4000-8000-000000000003', 1),
  ('af000000-0000-4000-8000-000000000003', null, 'ac000000-0000-4000-8000-000000000003', 2),
  (null, 'ae000000-0000-4000-8000-000000000005', 'ac000000-0000-4000-8000-000000000002', 1);
insert into public.event_media (event_id, uploaded_by, taken_when, storage_path, mime_type, byte_size) values
  ('ae000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-000000000001', 'before_treatment', 'x/1.jpg', 'image/jpeg', 1);
set local session_replication_role = origin;

set local role authenticated;
select pg_temp.act_as('aa000000-0000-4000-8000-000000000001');

select pg_temp.expect('mine: events I volunteered in', 'א ב ד', '[{"field":"mine","op":"is","values":["responder"]}]');
select pg_temp.expect('mine and another lead: my events that מוטי led, second lead included', 'א ד',
  '[{"field":"mine","op":"is","values":["responder"]},{"field":"lead","op":"is","values":["מוטי"]}]');
select pg_temp.expect('a plain person key and a condition hold together', 'א ד',
  '[{"field":"mine","op":"is","values":["responder"]}]', '{"person":"מוטי","person_role":"lead"}');
select pg_temp.expect('a date range narrows conditions', 'א',
  '[{"field":"mine","op":"is","values":["responder"]},{"field":"lead","op":"is","values":["מוטי"]}]',
  '{"date_from":"2026-11-06","date_to":"2026-11-06"}');
select pg_temp.expect('two people in two parts', 'ג',
  '[{"field":"lead","op":"is","values":["מוטי"]},{"field":"responder","op":"is","values":["יוסי"]},{"field":"origin","op":"is","values":["regular"]}]');
select pg_temp.expect('a name turned around', 'ב ז', '[{"field":"lead","op":"is_not","values":["מוטי"]}]');
select pg_temp.expect('a name nobody has finds nothing', '', '[{"field":"lead","op":"is","values":["אפרים"]}]');
select pg_temp.expect('shift events only', 'ה', '[{"field":"origin","op":"is","values":["shift"]}]');
select pg_temp.expect('without shift events', 'א ב ג ד ז', '[{"field":"origin","op":"is_not","values":["shift"]}]');
select pg_temp.expect('any of several vehicle kinds, from a volunteer report or a shift report', 'א ה',
  '[{"field":"vehicle_kind","op":"is","values":["בדיקה משא קל","בדיקה משא בינוני"]}]');
select pg_temp.expect('two vehicles', 'ג', '[{"field":"vehicle_count","op":"exactly","values":["2"]}]');
select pg_temp.expect('at least one vehicle', 'א ב ג ה', '[{"field":"vehicle_count","op":"at_least","values":["1"]}]');
select pg_temp.expect('two volunteers', 'ד', '[{"field":"responder_count","op":"exactly","values":["2"]}]');
select pg_temp.expect('100 ק״מ or more', 'ד', '[{"field":"km","op":"at_least","values":["100"]}]');
select pg_temp.expect('missing ק״מ: not a volunteer with no car, not a shift event', 'ג',
  '[{"field":"missing","op":"is","values":["km"]}]');
select pg_temp.expect('missing volunteer', 'ז', '[{"field":"missing","op":"is","values":["responders"]}]');
select pg_temp.expect('missing number or hours', 'ז', '[{"field":"missing","op":"is","values":["police_event_id","times"]}]');
select pg_temp.expect('with photos', 'א', '[{"field":"missing","op":"is_not","values":["photos"]}]');
select pg_temp.expect('not this type', 'ב ז', '[{"field":"event_type","op":"is_not","values":["בדיקה תאונה"]}]');
select pg_temp.expect('cancelled only', 'ו', '[{"field":"cancelled","op":"is","values":["yes"]}]');
select pg_temp.expect('on a Saturday', 'ג', '[{"field":"weekday","op":"is","values":["6"]}]');
select pg_temp.expect('at night, over midnight', 'א ג', '[{"field":"hours","op":"is","values":["22:00","06:00"]}]');
select pg_temp.expect('the night of the 6th runs into the 7th', 'א ג', '[{"field":"hours","op":"is","values":["22:00","06:00"]}]',
  '{"date_from":"2026-11-06","date_to":"2026-11-06"}');
select pg_temp.expect('the early hours of the 7th are not its night', '', '[{"field":"hours","op":"is","values":["22:00","06:00"]}]',
  '{"date_from":"2026-11-07","date_to":"2026-11-07"}');
select pg_temp.expect('Friday night holds Saturday 03:00', 'א ג',
  '[{"field":"hours","op":"is","values":["22:00","06:00"]},{"field":"weekday","op":"is","values":["5"]}]');
select pg_temp.expect('with an event number: a shift event counts by its real number', 'א ב ג ד ה',
  '[{"field":"missing","op":"is_not","values":["police_event_id"]}]');
select pg_temp.expect('with hours: a shift event with none is not there', 'א ב ג ד', '[{"field":"missing","op":"is_not","values":["times"]}]');
select pg_temp.expect('with ק״מ: only where a number was written', 'א ב ד', '[{"field":"missing","op":"is_not","values":["km"]}]');
select pg_temp.expect('a name inside another name is not that person', '', '[{"field":"lead","op":"is","values":["ונית"]}]');
select pg_temp.expect('the start of a name, and a family name', 'ב ד ז', '[{"field":"lead","op":"is","values":["שנייה"]}]');
select pg_temp.expect('in the morning', 'ב', '[{"field":"hours","op":"is","values":["08:00","11:59"]}]');
select pg_temp.expect('words that must not appear', 'ב ג ד ה ז', '[{"field":"words","op":"is_not","values":["גרר"]}]');
select pg_temp.expect('broken conditions are ignored and the date still counts', 'ז',
  '[{"field":"password","op":"is","values":["x"]},{"field":"km","op":"at_least","values":["1; drop table events"]},7,{"field":"hours","op":"is","values":["9","x"]}]',
  '{"date_from":"2026-11-04","date_to":"2026-11-04"}');
select pg_temp.expect('values that are not a list, or do not fit the field, are ignored', 'ז',
  '[{"field":"mine","op":"is","values":"responder"},{"field":"mine","op":"is","values":{"a":1}},{"field":"hours","op":"is","values":[null,"08:00"]},{"field":"cancelled","op":"is","values":["no"]},{"field":"lead","op":"at_least","values":["מוטי"]}]',
  '{"date_from":"2026-11-04","date_to":"2026-11-04"}');
select pg_temp.expect('not at night: an event with no hours is not counted', 'ב ד', '[{"field":"hours","op":"is_not","values":["22:00","06:00"]}]');
select pg_temp.expect('one letter is not a name', '', '[{"field":"lead","op":"is","values":["ר"]}]');

-- A volunteer: only their own events, and ק״מ conditions do not count.
select pg_temp.act_as('aa000000-0000-4000-8000-000000000004');
select pg_temp.expect('volunteer: conditions stay inside what they may open', 'ג ה', '[{"field":"lead","op":"is","values":["מוטי"]}]');
select pg_temp.expect('volunteer: turning a condition around opens nothing new', 'ג ה', '[{"field":"lead","op":"is_not","values":["רונית"]}]');
select pg_temp.expect('volunteer: a ק״מ condition is dropped', 'ג ה', '[{"field":"missing","op":"is_not","values":["km"]},{"field":"mine","op":"is","values":["responder"]}]');
select pg_temp.expect('volunteer: only the ק״מ part of a mixed condition is dropped', '',
  '[{"field":"missing","op":"is","values":["km","times"]},{"field":"origin","op":"is_not","values":["regular"]}]');
select pg_temp.expect('volunteer: a photo gap survives the ק״מ drop', 'ג ה', '[{"field":"missing","op":"is","values":["km","photos"]}]');
do $$ begin
  if public.app_search('{"conditions":[{"field":"km","op":"at_least","values":["5"]}]}') -> 'dropped' <> '["km"]' then
    raise warning 'not ok - volunteer: the dropped key is reported';
    perform set_config('test.failed', '1', false);
  end if;
  -- יוסי has no ק״מ in ג, so a rule that counted would find nothing.
  if cardinality(public.app_search_condition_events('[{"field":"km","op":"at_least","values":["100"]}]', null, null)) <> 2 then
    raise warning 'not ok - volunteer: ק״מ does not count in a direct call either';
    perform set_config('test.failed', '1', false);
  end if;
  if cardinality(public.app_search_condition_events('{"field":"km"}', null, null)) <> 2 then
    raise warning 'not ok - conditions that are not a list are ignored in a direct call';
    perform set_config('test.failed', '1', false);
  end if;
end $$;

reset role;
do $$ begin
  if not public.app_search_name_matches('ג''ורג'' בן-דוד C9', 'ג׳ורג׳ דוד') or not public.app_search_name_matches('ג׳ורג׳ כהן', 'גורג')
    or public.app_search_name_matches('אהרון שרון', 'רון') then
    raise exception 'names: quote marks and hyphens';
  end if;
end $$;
do $$ begin
  if has_function_privilege('anon', 'public.app_search_condition_events(jsonb, date, date)', 'execute')
    or has_function_privilege('anon', 'public.app_search(jsonb, text, int)', 'execute') then
    raise exception 'anon can run the search';
  end if;
  if coalesce(nullif(current_setting('test.failed', true), ''), '0')::int > 0 then
    raise exception 'conditions: % failed', current_setting('test.failed');
  end if;
  raise notice 'conditions: all % passed', current_setting('test.n');
end $$;
rollback;
