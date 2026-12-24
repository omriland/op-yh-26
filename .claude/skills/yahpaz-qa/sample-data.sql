-- Invented data for the private copy that QA videos are recorded on. Loaded by
-- test-copy.mjs into a freshly migrated local database, after the test users
-- exist. Every name, plate and place here is made up. Dates follow today.

\set ON_ERROR_STOP on
begin;

-- Members are named by the start of their email address: 'qa-responder', 'unit-1'.
create function pg_temp.member(name text) returns uuid language sql as
  $$ select id from public.profiles where email = name || '@yahpaz.test' $$;

create function pg_temp.today() returns date language sql as
  $$ select (timezone('Asia/Jerusalem', now()))::date $$;

insert into public.districts (name, sort_order) values
  -- 'צפון' and 'תל אביב' are the names a patrol car's shift events look up.
  ('צפון', 1), ('תל אביב', 2), ('שלוחה דרום', 3);
insert into public.event_types (name, sort_order) values
  -- The first four are the new-event sheet's main choices, by these names.
  ('תאונה', 1), ('תקוע', 2), ('נטוש', 3), ('הפוך', 4), ('חסימת ציר', 5), ('מפגע בכביש', 6);
insert into public.roads (name, sort_order) values ('כביש 901', 1), ('כביש 902', 2), ('כביש 903', 3);
insert into public.vehicle_kinds (name, sort_order) values ('פרטי', 1), ('משאית', 2), ('אופנוע', 3);

insert into public.vehicles (user_id, plate_number, model)
select id, '00000' || lpad(row_number() over (order by email)::text, 2, '0'), 'רכב בדיקה'
from public.profiles
where email like '%@yahpaz.test';

-- Events ------------------------------------------------------------------------

create temp table sample_events (
  police_id text, days_ago int, start_time time, lead text, responder text,
  event_type text, district text, road text, place text,
  status public.event_status, km numeric, cancelled boolean
) on commit drop;

insert into sample_events values
  ('9001', 0, '00:05', 'qa-shift-lead', 'qa-responder', 'תאונה', 'צפון', 'כביש 901', 'מחלף האלון', 'in_progress', 12, false),
  ('9002', 1, '09:30', 'qa-shift-lead', 'qa-responder', 'תקוע', 'תל אביב', 'כביש 902', 'צומת הברוש', 'partial', 24, false),
  ('9003', 3, '14:10', 'qa-shift-manager', 'qa-responder', 'חסימת ציר', 'שלוחה דרום', 'כביש 903', 'גשר התמר', 'done', 38, false),
  ('9004', 8, '18:45', 'qa-admin', 'unit-1', 'מפגע בכביש', 'צפון', 'כביש 902', 'מחלף הזית', 'done', 17, false),
  ('9005', 15, '07:20', 'qa-shift-lead', 'unit-2', 'תאונה', 'תל אביב', 'כביש 901', 'צומת הרימון', 'done', 52, false),
  ('9006', 34, '22:05', 'qa-shift-manager', 'unit-3', 'תקוע', 'שלוחה דרום', 'כביש 903', 'מחלף השקד', 'done', 41, false),
  ('9007', 2, '11:00', 'qa-super-admin', 'unit-1', 'חסימת ציר', 'תל אביב', 'כביש 901', 'צומת התאנה', 'draft', null, true);

insert into public.events (
  police_event_id, event_date, started_at, ended_at, shift_lead_id, event_type_id, district_id,
  road_id, location, notes, is_cancelled, patrol_callsign_prefix, patrol_callsign_number
)
select s.police_id, pg_temp.today() - s.days_ago,
  pg_temp.today() - s.days_ago + s.start_time,
  case when s.status = 'done' then pg_temp.today() - s.days_ago + s.start_time + interval '50 minutes' end,
  pg_temp.member(s.lead), t.id, d.id, r.id, s.place, 'אירוע בדיקה', s.cancelled, 'אביב', '900'
from sample_events s
join public.event_types t on t.name = s.event_type
join public.districts d on d.name = s.district
join public.roads r on r.name = s.road;

-- A member is asked for a report once the kilometres are in ('pending' with km).
insert into public.event_responders (
  event_id, responder_id, status, odometer_start, odometer_end, total_km, started_at, ended_at
)
select e.id, pg_temp.member(s.responder),
  (case s.status when 'done' then 'done' when 'partial' then 'in_progress' else 'pending' end)::public.participation_status,
  case when s.km is not null then 10000 end, 10000 + s.km, s.km, e.started_at, e.ended_at
from sample_events s
join public.events e on e.police_event_id = s.police_id;

update public.events e set status = s.status
from sample_events s
where e.police_event_id = s.police_id;

-- Shifts ------------------------------------------------------------------------

-- One closed (six days ago, past the crew's 48 hours to finish it), one open now, one planned for tomorrow.
create temp table sample_shifts (
  note text, starts timestamptz, hours int, lead text, crew text,
  vehicle public.shift_vehicle_type, kind public.shift_kind, status public.shift_status
) on commit drop;

insert into sample_shifts values
  ('משמרת סגורה לבדיקה', (pg_temp.today() - 6 + time '07:00') at time zone 'Asia/Jerusalem', 8,
    'qa-shift-manager', 'qa-responder', 'patrol_north', 'morning', 'closed'),
  ('משמרת פתוחה לבדיקה', date_trunc('minute', now()) - interval '10 minutes', 8,
    'qa-shift-lead', 'unit-1', 'patrol_center', 'reinforcement', 'in_progress'),
  ('משמרת מתוכננת לבדיקה', (pg_temp.today() + 1 + time '15:00') at time zone 'Asia/Jerusalem', 8,
    'qa-shift-lead', 'qa-responder', 'patrol_center', 'midday', 'draft');

insert into public.shifts (
  shift_date, starts_at, ends_at, shift_lead_id, vehicle_type, shift_kind, status, notes,
  odometer_start, odometer_end, total_km
)
select (timezone('Asia/Jerusalem', starts))::date, starts, starts + make_interval(hours => hours),
  pg_temp.member(lead), vehicle, kind, status, note,
  case when status <> 'draft' then 20000 end,
  case when status = 'closed' then 20120 end,
  case when status = 'closed' then 120 end
from sample_shifts;

insert into public.shift_responders (shift_id, responder_id)
select shifts.id, pg_temp.member(s.crew)
from sample_shifts s
join public.shifts on shifts.notes = s.note;

commit;
