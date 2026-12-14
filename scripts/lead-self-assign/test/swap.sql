-- Lead assigns self as responder (supabase/migrations/20261214120000_lead_self_assign_responder.sql).
-- Plain SQL, LOCAL database only:
--   scripts/app-review-demo/test/run-local-db.sh scripts/lead-self-assign/test/swap.sql
-- One transaction, rolled back. Prints "ok N - ..." per check; non-zero exit on any failure.
-- Never run this against the hosted project.

\set QUIET on
\o /dev/null
set client_min_messages = notice;
begin;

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

-- Runs p_sql and expects an error. p_msg null means any error is fine.
create function pg_temp.throws(p_sql text, p_msg text, p_label text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform pg_temp.ok(p_msg is null or sqlerrm = p_msg,
      case when p_msg is null or sqlerrm = p_msg then p_label
        else format('%s (got: %s)', p_label, sqlerrm) end);
    return;
  end;
  perform pg_temp.ok(false, p_label || ' (no error raised)');
end
$$;

-- Runs p_sql and expects the function's own raise (sqlstate P0001).
-- A missing function, a missing grant or a syntax error give another sqlstate and fail.
create function pg_temp.refused(p_sql text, p_label text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform pg_temp.ok(sqlstate = 'P0001',
      case when sqlstate = 'P0001' then p_label
        else format('%s (got %s: %s)', p_label, sqlstate, sqlerrm) end);
    return;
  end;
  perform pg_temp.ok(false, p_label || ' (no error raised)');
end
$$;

create function pg_temp.lives(p_sql text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform pg_temp.ok(false, format('%s (got %s: %s)', p_label, sqlstate, sqlerrm));
    return;
  end;
  perform pg_temp.ok(true, p_label);
end
$$;

create function pg_temp.rows(p_sql text) returns int language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end
$$;

create function pg_temp.act_as(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------------------
-- Fixtures (as postgres, RLS bypassed).
--   L1 main lead · L2 L3 other leads · L4 lead who is only a responder
--   R responder, not a lead · A admin
-- ---------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('a1000000-0000-4000-8000-000000000001', 'l1@test.local', '{"full_name":"אחמש ראשון","callsign":"T-L1"}'),
  ('a1000000-0000-4000-8000-000000000002', 'l2@test.local', '{"full_name":"אחמש שני","callsign":"T-L2"}'),
  ('a1000000-0000-4000-8000-000000000003', 'l3@test.local', '{"full_name":"אחמש שלישי","callsign":"T-L3"}'),
  ('a1000000-0000-4000-8000-000000000004', 'l4@test.local', '{"full_name":"אחמש כונן","callsign":"T-L4"}'),
  ('a1000000-0000-4000-8000-000000000005', 'r@test.local',  '{"full_name":"כונן","callsign":"T-R"}'),
  ('a1000000-0000-4000-8000-000000000006', 'a@test.local',  '{"full_name":"מנהל","callsign":"T-A"}');

insert into public.user_roles (user_id, role) values
  ('a1000000-0000-4000-8000-000000000001', 'shift_lead'),
  ('a1000000-0000-4000-8000-000000000002', 'shift_lead'),
  ('a1000000-0000-4000-8000-000000000003', 'shift_lead'),
  ('a1000000-0000-4000-8000-000000000004', 'shift_lead'),
  ('a1000000-0000-4000-8000-000000000005', 'responder'),
  ('a1000000-0000-4000-8000-000000000006', 'admin');

-- Events, one per scenario so no check depends on another.
--   e1 main alone · e2 main alone, bad picks · e3 main + two secondaries
--   e4 locked secondary · e5 non-lead caller · e6 shift-born
--   e7 direct writes · e8 old responder lead and the locked-secondary RPC
--   e9 cancelled
insert into public.events (id, shift_lead_id, police_event_id)
select ('e0000000-0000-4000-8000-00000000000' || n)::uuid,
  'a1000000-0000-4000-8000-000000000001', '900' || n
from generate_series(1, 8) as n
where n <> 6;

-- e9: a cancelled event.
insert into public.events (id, shift_lead_id, police_event_id, is_cancelled) values
  ('e0000000-0000-4000-8000-000000000009', 'a1000000-0000-4000-8000-000000000001', '9009', true);

insert into public.shifts (id, shift_date, shift_lead_id, vehicle_type) values
  ('5a000000-0000-4000-8000-000000000001', (timezone('Asia/Jerusalem', now()))::date,
   'a1000000-0000-4000-8000-000000000001', 'patrol_center');
insert into public.events (id, shift_lead_id, police_event_id, origin, shift_id) values
  ('e0000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000001', '9006',
   'shift', '5a000000-0000-4000-8000-000000000001');

-- e3: L2 was added before L3.
insert into public.event_secondary_leads (event_id, user_id, added_at) values
  ('e0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000002', now() - interval '2 hours'),
  ('e0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000003', now() - interval '1 hour');

-- e4: L2 is a locked secondary.
insert into public.event_secondary_leads (event_id, user_id, locked) values
  ('e0000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000002', true);

-- e5, e7: a plain responder is on the event.
insert into public.event_responders (event_id, responder_id) values
  ('e0000000-0000-4000-8000-000000000005', 'a1000000-0000-4000-8000-000000000005'),
  ('e0000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000005');

-- e2: L4 is a responder, so L4 cannot be the new main.
insert into public.event_responders (event_id, responder_id) values
  ('e0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000004');

set local role authenticated;

-- ------------------------------------------------ F1 main alone picks a new main
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
select pg_temp.lives(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000002')$$,
  'F1: main with no secondary swaps when a new main is chosen');
reset role;
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000001')
  = 'a1000000-0000-4000-8000-000000000002', 'F1: the chosen lead is the new main');
select pg_temp.ok(exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000001' and responder_id = 'a1000000-0000-4000-8000-000000000001'),
  'F1: the old main is now a responder');
select pg_temp.ok(not exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000001' and user_id = 'a1000000-0000-4000-8000-000000000001'),
  'F1: the old main is not left behind as a secondary');
set local role authenticated;

select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000002', null)$$,
  'F1: main with no secondary and no chosen main is refused');
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000001')$$,
  'F1: choosing yourself as the new main is refused');
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000005')$$,
  'F1: a new main without the shift_lead role is refused');
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000004')$$,
  'F1: a new main who is a responder on the event is refused');
reset role;
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000002')
  = 'a1000000-0000-4000-8000-000000000001', 'F1: a refused swap leaves the main unchanged');
select pg_temp.ok(not exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000002' and responder_id = 'a1000000-0000-4000-8000-000000000001'),
  'F1: a refused swap does not add the caller as a responder');
set local role authenticated;

-- --------------------------------------- F2 main with secondaries promotes one
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
select pg_temp.lives(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000002')$$,
  'F2: main with secondaries promotes the chosen secondary');
reset role;
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000003')
  = 'a1000000-0000-4000-8000-000000000002', 'F2: the chosen secondary is the new main');
select pg_temp.ok(not exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000003' and user_id = 'a1000000-0000-4000-8000-000000000002'),
  'F2: the promoted lead is no longer a secondary');
select pg_temp.ok(exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000003' and user_id = 'a1000000-0000-4000-8000-000000000003'),
  'F2: the other secondary stays');
select pg_temp.ok(exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000003' and responder_id = 'a1000000-0000-4000-8000-000000000001'),
  'F2: the old main is now a responder');
select pg_temp.ok(not exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000003' and user_id = 'a1000000-0000-4000-8000-000000000001'),
  'F2: the old main is not left behind as a secondary');
set local role authenticated;

-- ------------------------------------------- F3 a locked secondary can leave
select pg_temp.act_as('a1000000-0000-4000-8000-000000000002');
-- As the table owner: row security would hide the locked row and the trigger would never run.
reset role;
select pg_temp.throws(
  $$delete from public.event_secondary_leads
    where event_id = 'e0000000-0000-4000-8000-000000000004' and user_id = auth.uid()$$,
  'לא ניתן להסיר אחמ״ש משני שננעל בעריכה.',
  'F3: a locked secondary still cannot be deleted by a plain delete');
set local role authenticated;
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000003')$$,
  'F3: a secondary may not name a new main');
select pg_temp.lives(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000004', null)$$,
  'F3: a locked secondary leaves through the function');
reset role;
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000004')
  = 'a1000000-0000-4000-8000-000000000001', 'F3: the main is unchanged');
select pg_temp.ok(not exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000004' and user_id = 'a1000000-0000-4000-8000-000000000002'),
  'F3: the locked row is gone');
select pg_temp.ok(exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000004' and responder_id = 'a1000000-0000-4000-8000-000000000002'),
  'F3: the secondary is now a responder');
set local role authenticated;

-- ------------------------------------------------------------ who may call it
select pg_temp.act_as('a1000000-0000-4000-8000-000000000005');
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000005', null)$$,
  'a caller who is not a lead of the event is refused');
select pg_temp.act_as('a1000000-0000-4000-8000-000000000003');
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000005', null)$$,
  'a shift_lead who is not on this event is refused');
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select pg_temp.refused(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000005', null)$$,
  'a caller who is not signed in is refused');

-- ------------------------------------------------------- shift-born is refused
select pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
select pg_temp.throws(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000002')$$,
  'אי אפשר להשתבץ ככונן באירוע שנוצר ממשמרת.',
  'a shift-born event is refused with its own message');
select pg_temp.throws(
  $$select public.lead_self_assign_as_responder('e0000000-0000-4000-8000-000000000009', 'a1000000-0000-4000-8000-000000000002')$$,
  'אי אפשר להשתבץ ככונן באירוע שבוטל.',
  'a cancelled event is refused with its own message');
reset role;
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000009')
  = 'a1000000-0000-4000-8000-000000000001', 'a refused cancelled swap leaves the main unchanged');
select pg_temp.ok(not exists (select 1 from public.event_responders where event_id = 'e0000000-0000-4000-8000-000000000009'),
  'a refused cancelled swap adds no responder');
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000006')
  = 'a1000000-0000-4000-8000-000000000001', 'a refused shift-born swap leaves the main unchanged');

-- ----------------------------------------------- F4 the database rule itself
-- Plain writes as the table owner, so row security does not hide the trigger.
select pg_temp.throws(
  $$insert into public.event_responders (event_id, responder_id)
    values ('e0000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000001')$$,
  'אחמ״ש באירוע אינו יכול להיות גם כונן באותו אירוע.',
  'F4: inserting the main lead as a responder raises');

insert into public.event_secondary_leads (event_id, user_id)
  values ('e0000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000002');
select pg_temp.throws(
  $$insert into public.event_responders (event_id, responder_id)
    values ('e0000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000002')$$,
  'אחמ״ש באירוע אינו יכול להיות גם כונן באותו אירוע.',
  'F4: inserting a secondary lead as a responder raises');

insert into public.event_responders (event_id, responder_id)
  values ('e0000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000004');
select pg_temp.throws(
  $$insert into public.event_secondary_leads (event_id, user_id)
    values ('e0000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000004')$$,
  'אחמ״ש באירוע אינו יכול להיות גם כונן באותו אירוע.',
  'F4: adding a responder as a secondary lead raises');

select pg_temp.ok(pg_temp.rows($$update public.event_responders set status = 'done'
  where event_id = 'e0000000-0000-4000-8000-000000000007' and responder_id = 'a1000000-0000-4000-8000-000000000005'$$) = 1,
  'F4: an ordinary responder row still updates');

set local role authenticated;
select pg_temp.act_as('a1000000-0000-4000-8000-000000000006');
select pg_temp.throws(
  $$update public.events set shift_lead_id = 'a1000000-0000-4000-8000-000000000004'
    where id = 'e0000000-0000-4000-8000-000000000007'$$,
  'אחמ״ש באירוע אינו יכול להיות גם כונן באותו אירוע.',
  'F4: an admin cannot make a responder the main lead');
reset role;

-- A shift-born event is exempt: a lead's responder row is kept, with no error.
select pg_temp.lives(
  $$insert into public.event_responders (event_id, responder_id)
    values ('e0000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000001')$$,
  'F4: a lead as responder on a shift-born event does not raise');
select pg_temp.ok(exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000006' and responder_id = 'a1000000-0000-4000-8000-000000000001'),
  'F4: a lead''s responder row on a shift-born event is kept');
select pg_temp.lives(
  $$insert into public.event_responders (event_id, responder_id)
    values ('e0000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000005')$$,
  'F4: a plain responder on a shift-born event is still added');
select pg_temp.ok(exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000006' and responder_id = 'a1000000-0000-4000-8000-000000000005'),
  'F4: the plain responder row on a shift-born event is saved');

-- The other two exemptions of a shift-born event: a responder as secondary lead,
-- and a responder as the main lead. Each check fails if its exemption is removed.
insert into public.event_responders (event_id, responder_id)
  values ('e0000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000004');
select pg_temp.lives(
  $$insert into public.event_secondary_leads (event_id, user_id)
    values ('e0000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000004')$$,
  'F4: a responder as secondary lead on a shift-born event does not raise');
select pg_temp.ok(exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000006' and user_id = 'a1000000-0000-4000-8000-000000000004'),
  'F4: the secondary lead row for a responder on a shift-born event is kept');

insert into public.event_responders (event_id, responder_id)
  values ('e0000000-0000-4000-8000-000000000006', 'a1000000-0000-4000-8000-000000000003');
select set_config('yahpaz.shift_born_lead_change', 'e0000000-0000-4000-8000-000000000006', true);
select pg_temp.lives(
  $$update public.events set shift_lead_id = 'a1000000-0000-4000-8000-000000000003'
    where id = 'e0000000-0000-4000-8000-000000000006'$$,
  'F4: a responder as main lead of a shift-born event does not raise');
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000006')
  = 'a1000000-0000-4000-8000-000000000003',
  'F4: the main lead of a shift-born event can be someone who is a responder');
select set_config('yahpaz.shift_born_lead_change', '', true);

-- ------------------------------ upsert_locked_secondary_lead skips a responder
-- e8 holds an old row: a lead who is already a responder (the rule did not exist then).
alter table public.event_responders disable trigger user;
insert into public.event_responders (event_id, responder_id)
  values ('e0000000-0000-4000-8000-000000000008', 'a1000000-0000-4000-8000-000000000004');
alter table public.event_responders enable trigger user;

select pg_temp.ok(pg_temp.rows($$update public.event_responders set status = 'done'
  where event_id = 'e0000000-0000-4000-8000-000000000008' and responder_id = 'a1000000-0000-4000-8000-000000000004'$$) = 1,
  'F4: an old row where a lead is also a responder still updates');

select pg_temp.lives(
  $$select public.upsert_locked_secondary_lead('e0000000-0000-4000-8000-000000000008', 'a1000000-0000-4000-8000-000000000004')$$,
  'upsert_locked_secondary_lead does not raise for a responder');
select pg_temp.ok(not exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000008' and user_id = 'a1000000-0000-4000-8000-000000000004'),
  'upsert_locked_secondary_lead skips a responder');
select pg_temp.lives(
  $$select public.upsert_locked_secondary_lead('e0000000-0000-4000-8000-000000000008', 'a1000000-0000-4000-8000-000000000003')$$,
  'upsert_locked_secondary_lead still runs for a lead who is not a responder');
select pg_temp.ok(exists (select 1 from public.event_secondary_leads
  where event_id = 'e0000000-0000-4000-8000-000000000008' and user_id = 'a1000000-0000-4000-8000-000000000003' and locked),
  'upsert_locked_secondary_lead still locks in a lead who is not a responder');

-- ------------------------------ promote_responder_to_main_lead is one step
-- e10 has L1 as main and L4 (a lead) plus R on the crew.
reset role;
insert into public.events (id, shift_lead_id, police_event_id) values
  ('e0000000-0000-4000-8000-000000000010', 'a1000000-0000-4000-8000-000000000001', '9010');
insert into public.event_responders (event_id, responder_id)
  select 'e0000000-0000-4000-8000-000000000010', 'a1000000-0000-4000-8000-000000000005';
select set_config('yahpaz.shift_born_lead_change', '', true);
insert into public.event_responders (event_id, responder_id)
  values ('e0000000-0000-4000-8000-000000000010', 'a1000000-0000-4000-8000-000000000004');

set local role authenticated;
select pg_temp.act_as('a1000000-0000-4000-8000-000000000002');
select pg_temp.throws(
  $$select public.promote_responder_to_main_lead('e0000000-0000-4000-8000-000000000010', 'a1000000-0000-4000-8000-000000000004')$$,
  'רק מנהל יכול להחליף אחמ״ש ראשי.',
  'promote: a lead who is not the main or an admin is refused');
reset role;
select pg_temp.ok(exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000010' and responder_id = 'a1000000-0000-4000-8000-000000000004'),
  'promote: a refused promotion leaves the responder row');

set local role authenticated;
select pg_temp.act_as('a1000000-0000-4000-8000-000000000006');
select pg_temp.throws(
  $$select public.promote_responder_to_main_lead('e0000000-0000-4000-8000-000000000010', 'a1000000-0000-4000-8000-000000000005')$$,
  'אחמ״ש ראשי חייב להיות משתמש עם תפקיד אחמ״ש.',
  'promote: a new main without the lead role is refused');
reset role;
select pg_temp.ok(exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000010' and responder_id = 'a1000000-0000-4000-8000-000000000005'),
  'promote: a promotion refused by the lead-role check leaves the responder row');

set local role authenticated;
select pg_temp.act_as('a1000000-0000-4000-8000-000000000006');
select pg_temp.lives(
  $$select public.promote_responder_to_main_lead('e0000000-0000-4000-8000-000000000010', 'a1000000-0000-4000-8000-000000000004')$$,
  'promote: an admin promotes a responder who is a lead');
reset role;
select pg_temp.ok((select shift_lead_id from public.events where id = 'e0000000-0000-4000-8000-000000000010')
  = 'a1000000-0000-4000-8000-000000000004',
  'promote: the responder is now the main lead');
select pg_temp.ok(not exists (select 1 from public.event_responders
  where event_id = 'e0000000-0000-4000-8000-000000000010' and responder_id = 'a1000000-0000-4000-8000-000000000004'),
  'promote: the responder row is gone');

do $$
begin
  if coalesce(nullif(current_setting('test.failed', true), ''), '0')::int > 0 then
    raise exception '% of % checks failed', current_setting('test.failed'), current_setting('test.n');
  end if;
  raise notice 'all % checks passed', current_setting('test.n');
end
$$;

rollback;
