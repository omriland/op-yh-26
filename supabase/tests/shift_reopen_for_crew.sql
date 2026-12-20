-- Checks for 20261220120000_shift_reopen_for_crew.sql.
--
-- For a throwaway local Postgres only, never for the Supabase project. It builds a small
-- stand-in schema (only the tables, enums and helpers the migration reads), loads the real
-- migration file and the live-shift refusal text, then checks the behaviour. Run from the
-- repository root:
--
--   createdb reopen_check && psql -v ON_ERROR_STOP=1 -d reopen_check -f supabase/tests/shift_reopen_for_crew.sql
--
-- Each check raises an exception when the behaviour is wrong and prints a notice when it is right.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('test.uid', true), '')::uuid
$$;

create or replace function auth.role() returns text language sql stable as $$
  select nullif(current_setting('test.role', true), '')
$$;

create type public.app_role as enum ('admin', 'shift_manager', 'shift_lead', 'responder', 'super_admin');
create type public.event_status as enum ('draft', 'in_progress', 'partial', 'done');
create type public.participation_status as enum ('pending', 'in_progress', 'done');
create type public.event_origin as enum ('manual', 'shift');
create type public.shift_status as enum ('draft', 'in_progress', 'closed');

create table public.user_roles (user_id uuid not null, role public.app_role not null);
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  shift_date date not null,
  starts_at timestamptz,
  ends_at timestamptz,
  status public.shift_status not null default 'in_progress',
  is_demo boolean not null default false,
  shift_lead_id uuid,
  odometer_start numeric,
  odometer_end numeric,
  notes text
);
create table public.shift_responders (
  shift_id uuid not null references public.shifts (id) on delete cascade,
  responder_id uuid not null
);
create table public.events (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid references public.shifts (id),
  origin public.event_origin not null default 'shift',
  status public.event_status not null default 'in_progress',
  is_cancelled boolean not null default false,
  shift_lead_id uuid,
  police_event_id text,
  treatment_detail text,
  emergency_means boolean,
  treatment_notes text,
  road_id uuid,
  location text,
  on_site_patrol text,
  location_place_id text,
  location_lat double precision,
  location_lng double precision,
  last_saved_by uuid,
  updated_at timestamptz not null default now()
);
create table public.event_responders (
  event_id uuid not null references public.events (id) on delete cascade,
  responder_id uuid not null,
  status public.participation_status not null default 'pending',
  updated_at timestamptz not null default now()
);
create table public.event_treated_vehicles (
  event_id uuid not null,
  vehicle_kind_id uuid not null,
  quantity int not null
);
create table public.event_treated_plates (
  event_id uuid not null,
  plate_number text not null,
  model text,
  color text,
  left_where text,
  manufacturer text,
  logo_slug text,
  sort_order int
);

-- Stand-in for the status trigger: closed while every event is done, draft otherwise.
create function public.refresh_status_stub() returns trigger language plpgsql as $$
begin
  update public.shifts s
  set status = case when exists (
    select 1 from public.events e where e.shift_id = s.id and e.status is distinct from 'done'
  ) then 'draft'::public.shift_status else 'closed'::public.shift_status end
  where s.id = coalesce(new.shift_id, old.shift_id);
  return null;
end $$;
create trigger refresh_status_stub after update of status on public.events
  for each row execute function public.refresh_status_stub();

-- Stand-in for the auto-secondary trigger: records when it would have fired.
create table public.secondary_probe (event_id uuid, skipped boolean);
create function public.secondary_probe_stub() returns trigger language plpgsql as $$
begin
  insert into public.secondary_probe values (new.id, current_setting('yahpaz.skip_auto_secondary', true) = '1');
  return null;
end $$;
create trigger secondary_probe_stub after update of status on public.events
  for each row execute function public.secondary_probe_stub();

create function public.has_role(uid uuid, r public.app_role) returns boolean
  language sql stable as $$ select exists (select 1 from public.user_roles where user_id = uid and role = r) $$;
create function public.is_assigned_to_shift(p_shift_id uuid) returns boolean
  language sql stable as $$
  select exists (select 1 from public.shift_responders where shift_id = p_shift_id and responder_id = auth.uid())
$$;
create function public.is_shift_unrestricted_user() returns boolean
  language sql stable as $$
  select public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'shift_lead')
$$;
create function public.is_app_review_demo_caller() returns boolean language sql stable as $$ select false $$;
create function public.checked_shift_born_lead_change(p_event_id uuid, p_current uuid, p_new uuid)
  returns uuid language sql stable as $$ select null::uuid $$;
create function public.raise_crew_window_closed(p_shift_id uuid) returns void language plpgsql stable as $$
begin
  if exists (select 1 from public.shifts s where s.id = p_shift_id and now() < s.starts_at) then
    raise exception 'המשמרת עוד לא התחילה.';
  end if;
  raise exception 'חלון התיעוד של המשמרת נסגר.';
end;
$$;

\i supabase/migrations/20261220120000_shift_reopen_for_crew.sql

create function pg_temp.act_as(user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('test.uid', coalesce(user_id::text, ''), false);
end $$;

create function pg_temp.fails_with(statement text, expected text) returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when others then
  if sqlerrm like '%' || expected || '%' then return true; end if;
  raise exception 'wrong error for %: got %', statement, sqlerrm;
end $$;

do $$
declare
  boss uuid := gen_random_uuid();
  lead uuid := gen_random_uuid();
  crew uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  hours_old uuid;
  hours_fresh uuid;
  legacy_old uuid;
  legacy_recent uuid;
  open_unfinished uuid;
  ev_done uuid;
  ev_other uuid;
  ev_cancelled uuid;
  ev_pending uuid;
  ev_legacy_done uuid;
  ev_legacy_old uuid;
  until_ts timestamptz;
  stored record;
begin
  insert into public.user_roles values (boss, 'super_admin'), (boss, 'admin'), (lead, 'shift_lead'), (crew, 'responder');

  insert into public.shifts (shift_date, starts_at, ends_at, status, odometer_start, odometer_end, notes)
  values ((now() - interval '40 days')::date, now() - interval '40 days 8 hours', now() - interval '40 days', 'closed', 100, 150, 'kept')
  returning id into hours_old;
  insert into public.shifts (shift_date, starts_at, ends_at, status)
  values ((now() - interval '2 days')::date, now() - interval '2 days 8 hours', now() - interval '2 days', 'closed')
  returning id into hours_fresh;
  insert into public.shifts (shift_date, status) values ((now() - interval '40 days')::date, 'closed')
  returning id into legacy_old;
  insert into public.shifts (shift_date, status) values ((now() - interval '10 days')::date, 'closed')
  returning id into legacy_recent;
  insert into public.shifts (shift_date, status) values ((now() - interval '40 days')::date, 'draft')
  returning id into open_unfinished;

  insert into public.shift_responders (shift_id, responder_id)
  select id, crew from public.shifts;

  insert into public.events (shift_id, status, treatment_detail) values (hours_old, 'done', 'a') returning id into ev_done;
  insert into public.events (shift_id, status, treatment_detail) values (hours_old, 'done', 'b') returning id into ev_other;
  insert into public.events (shift_id, status, is_cancelled) values (hours_old, 'done', true) returning id into ev_cancelled;
  insert into public.events (shift_id, status) values (hours_old, 'in_progress') returning id into ev_pending;
  insert into public.events (shift_id, status, treatment_detail) values (legacy_recent, 'done', 'c') returning id into ev_legacy_done;
  insert into public.events (shift_id, status, treatment_detail) values (legacy_old, 'done', 'd') returning id into ev_legacy_old;
  insert into public.event_responders (event_id, responder_id, status)
  select id, crew, 'done' from public.events where status = 'done';

  -- 1. Nothing is open for the crew on an old shift before the reopen.
  perform pg_temp.act_as(crew);
  assert not public.shift_open_for_crew(hours_old), 'hours shift older than 30 days must be closed';
  assert public.shift_open_for_crew(hours_fresh), 'hours shift inside 30 days must be open';
  assert not public.shift_event_window_open(hours_old), 'event window closed after 30 days';
  assert not public.can_edit_shift_as_assigned(legacy_old), 'legacy shift older than 30 days must be closed';
  assert public.can_edit_shift_as_assigned(legacy_recent), 'legacy shift inside 30 days must be open';
  assert not public.crew_may_write_event(ev_legacy_old), 'legacy event older than 30 days must be locked';
  assert pg_temp.fails_with(format('select public.reopen_shift_for_crew(%L)', hours_old), 'אין הרשאה'),
    'crew must not reopen a shift';
  raise notice 'check 1 ok';

  -- 2. Only the super admin reopens; lead and admin-less users are refused.
  perform pg_temp.act_as(lead);
  assert pg_temp.fails_with(format('select public.reopen_shift_for_crew(%L)', hours_old), 'אין הרשאה'),
    'a shift lead must not reopen a shift';
  assert pg_temp.fails_with(format('select public.close_shift_reopen(%L)', hours_old), 'אין הרשאה'),
    'a shift lead must not close a reopen';
  perform pg_temp.act_as(null);
  assert pg_temp.fails_with(format('select public.reopen_shift_for_crew(%L)', hours_old), 'אין הרשאה'),
    'no signed-in user must not reopen a shift';
  perform set_config('test.role', 'anon', false);
  assert pg_temp.fails_with(
    format('update public.shifts set crew_reopened_until = now() + interval ''3 days'' where id = %L', hours_old),
    'אין הרשאה'), 'the anonymous role must not write the window';
  perform set_config('test.role', '', false);
  raise notice 'check 2 ok';

  -- 3. The crew cannot write the reopen columns, the super admin cannot bypass the functions.
  perform pg_temp.act_as(crew);
  assert pg_temp.fails_with(
    format('update public.shifts set crew_reopened_until = now() + interval ''30 days'' where id = %L', hours_old),
    'אין הרשאה'), 'crew direct update must be refused';
  perform pg_temp.act_as(boss);
  assert pg_temp.fails_with(
    format('update public.shifts set crew_reopened_by = %L where id = %L', boss, hours_old),
    'אין הרשאה'), 'direct update, even by a super admin, must be refused';
  assert pg_temp.fails_with(
    format('insert into public.shifts (shift_date, crew_reopened_until) values (current_date, now() + interval ''3 days'')'),
    'אין הרשאה'), 'insert with a window must be refused';
  perform pg_temp.act_as(crew);
  update public.shifts set notes = 'edited by crew' where id = hours_old;
  update public.shifts set notes = 'kept' where id = hours_old;
  perform pg_temp.act_as(null);
  update public.shifts set crew_reopened_by = boss where id = hours_old;
  update public.shifts set crew_reopened_by = null where id = hours_old;
  raise notice 'check 3 ok';

  -- 4. Argument and state checks.
  perform pg_temp.act_as(boss);
  assert pg_temp.fails_with(format('select public.reopen_shift_for_crew(%L, 0)', hours_old), 'בין 1 ל־30'), 'days 0';
  assert pg_temp.fails_with(format('select public.reopen_shift_for_crew(%L, 31)', hours_old), 'בין 1 ל־30'), 'days 31';
  assert pg_temp.fails_with(format('select public.reopen_shift_for_crew(%L)', open_unfinished), 'רק משמרת שנסגרה'),
    'a shift that was never finished must be refused';
  assert pg_temp.fails_with(
    format('select public.reopen_shift_for_crew(%L, 7, array[%L]::uuid[])', hours_old, ev_cancelled),
    'כבוטל'), 'a cancelled event must be refused';
  assert pg_temp.fails_with(
    format('select public.reopen_shift_for_crew(%L, 7, array[%L]::uuid[])', hours_old, ev_pending),
    'עוד לא הושלם'), 'an unfinished event must be refused';
  assert pg_temp.fails_with(
    format('select public.reopen_shift_for_crew(%L, 7, array[%L]::uuid[])', hours_old, ev_legacy_old),
    'אינו שייך'), 'an event of another shift must be refused';
  select crew_reopened_until into until_ts from public.shifts where id = hours_old;
  assert until_ts is null, 'a refused call must leave the shift untouched';
  raise notice 'check 4 ok';

  -- 5. Reopen an old shift with hours, ticking one done event.
  until_ts := public.reopen_shift_for_crew(hours_old, 7, array[ev_done]);
  assert until_ts between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour', 'seven days';
  select * into stored from public.shifts where id = hours_old;
  assert stored.status = 'draft', 'reopening an event moves the stamp off closed (the status trigger ran)';
  assert (select skipped from public.secondary_probe where event_id = ev_done), 'reopened events skip the auto-secondary lock';
  assert current_setting('yahpaz.shift_reopen_rpc', true) = '', 'the bypass setting is reset';
  assert stored.crew_reopened_by = boss and stored.crew_reopened_at is not null, 'who and when are recorded';
  assert stored.odometer_start = 100 and stored.odometer_end = 150 and stored.notes = 'kept',
    'odometers and notes stay';
  assert (select status from public.events where id = ev_done) = 'in_progress', 'the ticked event is open again';
  assert (select status from public.event_responders where event_id = ev_done) = 'pending', 'its crew row is pending';
  assert (select status from public.events where id = ev_other) = 'done', 'an unticked event stays done';
  assert (select status from public.event_responders where event_id = ev_other) = 'done', 'its crew row stays done';
  assert (select is_cancelled and status = 'done' from public.events where id = ev_cancelled), 'a cancelled event stays';
  perform pg_temp.act_as(crew);
  assert public.shift_open_for_crew(hours_old), 'crew window is open';
  assert public.shift_event_window_open(hours_old), 'new events are allowed';
  perform pg_temp.act_as(outsider);
  assert not public.shift_open_for_crew(hours_old), 'someone off the crew stays out';
  raise notice 'check 5 ok';

  -- 6. A second press (the stamp is draft by now) replaces the date, and close ends the window.
  perform pg_temp.act_as(boss);
  until_ts := public.reopen_shift_for_crew(hours_old, 2);
  assert until_ts < now() + interval '2 days 1 hour', 'second press replaces the date';
  perform public.close_shift_reopen(hours_old);
  perform pg_temp.act_as(crew);
  assert not public.shift_open_for_crew(hours_old), 'closed reopen ends the window';
  assert not public.shift_event_window_open(hours_old), 'and the event window';
  raise notice 'check 6 ok';

  -- 7. A shift without hours: reopen lets the crew edit and reopen a done event.
  perform pg_temp.act_as(crew);
  assert pg_temp.fails_with(
    format('select public.save_shift_born_event_fill(%L, (select updated_at from public.events where id = %L), null, null, false, null, null, false)', ev_legacy_done, ev_legacy_done),
    'התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.'), 'done legacy event is locked before the reopen';
  assert pg_temp.fails_with(
    format('select public.save_shift_born_event_fill(%L, (select updated_at from public.events where id = %L), null, null, false, null, null, false, null, null, ''[]'', true)', ev_legacy_done, ev_legacy_done),
    'התיעוד כבר הושלם'), 'and cannot be reopened';
  perform pg_temp.act_as(boss);
  perform public.reopen_shift_for_crew(legacy_recent, 7);
  perform pg_temp.act_as(crew);
  assert public.can_edit_shift_as_assigned(legacy_recent), 'legacy shift editable';
  perform public.save_shift_born_event_fill(
    ev_legacy_done, (select updated_at from public.events where id = ev_legacy_done),
    null, 'c edited', false, null, null, false);
  assert (select status from public.events where id = ev_legacy_done) = 'done', 'a plain save keeps the event done';
  assert (select treatment_detail from public.events where id = ev_legacy_done) = 'c edited', 'the edit was saved';
  perform public.save_shift_born_event_fill(
    ev_legacy_done, (select updated_at from public.events where id = ev_legacy_done),
    null, 'c edited', false, null, null, false, null, null, '[]', true);
  assert (select status from public.events where id = ev_legacy_done) = 'in_progress', 'reopened by the crew';
  assert (select status from public.event_responders where event_id = ev_legacy_done) = 'pending', 'crew row pending';
  raise notice 'check 7 ok';

  -- 8. Past shift_date + 30 on a shift without hours.
  perform pg_temp.act_as(crew);
  assert pg_temp.fails_with(
    format('select public.save_shift_born_event_fill(%L, (select updated_at from public.events where id = %L), null, null, false, null, null, false)', ev_legacy_old, ev_legacy_old),
    'חלון התיעוד של המשמרת נסגר.'), 'locked past 30 days';
  perform pg_temp.act_as(boss);
  perform public.reopen_shift_for_crew(legacy_old, 3, array[ev_legacy_old]);
  perform pg_temp.act_as(crew);
  assert public.crew_may_write_event(ev_legacy_old), 'legacy event writable in the window';
  perform public.save_shift_born_event_fill(
    ev_legacy_old, (select updated_at from public.events where id = ev_legacy_old),
    null, 'd edited', false, null, null, true);
  assert (select status from public.events where id = ev_legacy_old) = 'done', 'finishing again closes the event';
  raise notice 'check 8 ok';

  -- 9. Reopening something not allowed stays refused when no window is open.
  perform pg_temp.act_as(crew);
  assert pg_temp.fails_with(
    format('select public.save_shift_born_event_fill(%L, (select updated_at from public.events where id = %L), null, null, false, null, null, false, null, null, ''[]'', true)', ev_other, ev_other),
    'חלון התיעוד של המשמרת נסגר.'), 'crew cannot reopen on an old hours shift without a window';
  raise notice 'check 9 ok';
end $$;
