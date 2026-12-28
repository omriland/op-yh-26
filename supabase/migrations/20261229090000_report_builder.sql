-- Reports in chat: the numbers behind a report, the records behind a number, and saved reports.
--
-- Claude writes the look of a report and names the queries it needs. It never sees a number.
-- report_compute and report_records answer those queries as the signed-in manager: security
-- invoker, so RLS decides what counts. The queries come from the browser and are untrusted:
-- every name is compared with a closed list and nothing is built into SQL text.
-- supabase/functions/_shared/reportCatalog.ts holds the same names.
--
-- Three kinds of records: events (with the events of shifts), shifts and media. A measure counts
-- one kind only, so a report that mixes kinds counts nothing twice. Idempotent, in one transaction.

begin;

-- ---------------------------------------------------------------------------
-- Who may use reports
-- ---------------------------------------------------------------------------

create or replace function public.can_build_reports()
returns boolean
language sql
stable
set search_path = public
as $$
  select public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin');
$$;

create or replace function public.require_report_builder()
returns void
language plpgsql
stable
set search_path = public
as $$
begin
  if not public.can_build_reports() then
    raise exception 'reports are for managers only' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- One shape for the three kinds of records
-- ---------------------------------------------------------------------------

-- people, people_km and people_roles are aligned: who drove to the event, was on the shift or
-- uploaded the photo. So are vehicle_kinds and vehicle_counts; an empty kind is a vehicle known
-- only by its plate. An event that was also opened from a shift is two rows with one record_key;
-- only one of them has is_first, so it counts once, like in report_activity_summary.
drop type if exists public.report_fact cascade;
create type public.report_fact as (
  record_id uuid,
  record_key text,
  is_first boolean,
  event_id uuid,
  day date,
  clock text,
  lead_id uuid,
  people uuid[],
  people_km numeric[],
  people_roles text[],
  district text,
  road text,
  event_type text,
  origin text,
  status text,
  vehicle_kinds text[],
  vehicle_counts numeric[],
  shift_kind text,
  shift_vehicle text,
  taken_when text,
  is_video boolean,
  is_open boolean,
  is_without_media boolean,
  vehicles numeric,
  minutes numeric,
  hours numeric,
  km numeric,
  events_count numeric
);

-- The highest role of each person, as the app's menus name it. A super admin is a manager here.
-- Definer, because someone who is only a super admin may not read the roles table, and would then
-- see every אחמ״ש as a volunteer. Whoever may not build reports gets nothing.
create or replace function public.report_people_roles()
returns table (user_id uuid, role text)
language sql
stable
security definer
set search_path = public
as $$
  select ur.user_id,
    case
      when bool_or(ur.role in ('admin', 'super_admin')) then 'admin'
      when bool_or(ur.role = 'shift_manager') then 'shift_manager'
      when bool_or(ur.role = 'shift_lead') then 'shift_lead'
      else 'responder'
    end
  from public.user_roles ur
  where (select public.can_build_reports())
  group by ur.user_id;
$$;

-- Reading the treated vehicles and the photos is most of the work, so a report that asks about
-- neither says so and gets nulls there.
create or replace function public.report_event_facts(p_from date, p_to date, p_with_vehicles boolean, p_with_media boolean)
returns setof public.report_fact
language sql
stable
security invoker
set search_path = public
as $$
  with ev as materialized (
    select e.*, ek.event_key, ek.is_counted,
      -- An event opened twice waits for its report while either copy does.
      bool_or(not e.is_cancelled and e.status <> 'done') over (partition by ek.event_key) as is_open
    from public.events e
    join public.event_counting_keys(p_from, p_to) ek on ek.event_id = e.id
    where e.event_date between p_from and p_to
  ),
  crew as (
    select er.event_id,
      array_agg(er.responder_id order by er.id) as people,
      -- Frozen kilometres wait for a decision and do not count, as in the fixed reports.
      array_agg(case when er.frozen_over_60km or er.frozen_suspicious_duplicate then 0 else coalesce(er.total_km, 0) end order by er.id) as km,
      array_agg(coalesce(pr.role, 'responder') order by er.id) as roles
    from public.event_responders er
    join ev on ev.id = er.event_id
    left join public.report_people_roles() pr on pr.user_id = er.responder_id
    group by er.event_id
  ),
  -- Vehicles are written on the event itself or on one of its responders.
  treated as (
    select kinds.event_id, sum(kinds.quantity) as quantity, array_agg(kinds.name order by kinds.name) as names,
      array_agg(kinds.quantity order by kinds.name) as counts
    from (
    select x.event_id, k.name, sum(x.quantity)::numeric as quantity
    from (
      select tv.event_id, tv.vehicle_kind_id, tv.quantity
      from public.event_treated_vehicles tv
      join ev on ev.id = tv.event_id
      where p_with_vehicles
      union all
      select er.event_id, tv.vehicle_kind_id, tv.quantity
      from public.event_responders er
      join ev on ev.id = er.event_id
      join public.event_treated_vehicles tv on tv.event_responder_id = er.id
      where p_with_vehicles
    ) as x
    join public.vehicle_kinds k on k.id = x.vehicle_kind_id
    group by x.event_id, k.name
    ) as kinds
    group by kinds.event_id
  ),
  plates as (
    select x.event_id, count(distinct x.plate_digits) as quantity
    from (
      select tp.event_id, tp.plate_digits
      from public.event_treated_plates tp
      join ev on ev.id = tp.event_id
      where p_with_vehicles
      union all
      select er.event_id, tp.plate_digits
      from public.event_responders er
      join ev on ev.id = er.event_id
      join public.event_treated_plates tp on tp.event_responder_id = er.id
      where p_with_vehicles
    ) as x
    group by x.event_id
  ),
  with_media as (
    select distinct ev.event_key from public.event_media m join ev on ev.id = m.event_id where p_with_media
  )
  select
    ev.id,
    ev.event_key,
    ev.is_counted,
    ev.id,
    ev.event_date,
    to_char(ev.started_at, 'HH24:MI'),
    ev.shift_lead_id,
    coalesce(crew.people, '{}'),
    coalesce(crew.km, '{}'),
    coalesce(crew.roles, '{}'),
    d.name,
    r.name,
    t.name,
    case when ev.origin = 'shift' then 'shift' else 'regular' end,
    case when ev.is_cancelled then 'cancelled' when ev.is_open then 'open' else 'done' end,
    coalesce(treated.names, '{}') || case when plates.quantity > coalesce(treated.quantity, 0) then array[''] else '{}' end,
    coalesce(treated.counts, '{}') || case when plates.quantity > coalesce(treated.quantity, 0)
      then array[plates.quantity - coalesce(treated.quantity, 0)] else '{}' end,
    s.shift_kind::text,
    s.vehicle_type::text,
    null::text,
    null::boolean,
    ev.is_open,
    case when p_with_media then not ev.is_cancelled and with_media.event_key is null end,
    case when p_with_vehicles then greatest(coalesce(treated.quantity, 0), coalesce(plates.quantity, 0)) end,
    case when ev.ended_at > ev.started_at then extract(epoch from ev.ended_at - ev.started_at) / 60 end,
    null::numeric,
    null::numeric,
    null::numeric
  from ev
  left join crew on crew.event_id = ev.id
  left join treated on treated.event_id = ev.id
  left join plates on plates.event_id = ev.id
  left join with_media on with_media.event_key = ev.event_key
  left join public.districts d on d.id = ev.district_id
  left join public.roads r on r.id = ev.road_id
  left join public.event_types t on t.id = ev.event_type_id
  left join public.shifts s on s.id = ev.shift_id;
$$;

create or replace function public.report_shift_facts(p_from date, p_to date)
returns setof public.report_fact
language sql
stable
security invoker
set search_path = public
as $$
  with crew as (
    select sr.shift_id,
      array_agg(sr.responder_id order by sr.id) as people,
      array_agg(0::numeric) as km,
      array_agg(coalesce(pr.role, 'responder') order by sr.id) as roles
    from public.shift_responders sr
    left join public.report_people_roles() pr on pr.user_id = sr.responder_id
    group by sr.shift_id
  ),
  born as (
    select e.shift_id, count(*) as events from public.events e where e.shift_id is not null group by e.shift_id
  )
  select
    s.id, s.id::text, true, null::uuid, s.shift_date,
    to_char(timezone('Asia/Jerusalem', s.starts_at), 'HH24:MI'),
    s.shift_lead_id,
    coalesce(crew.people, '{}'), coalesce(crew.km, '{}'), coalesce(crew.roles, '{}'),
    null::text, null::text, null::text, null::text, null::text, '{}'::text[], '{}'::numeric[],
    s.shift_kind::text, s.vehicle_type::text,
    null::text, null::boolean, null::boolean, null::boolean, null::numeric, null::numeric,
    case when s.ends_at > s.starts_at then extract(epoch from s.ends_at - s.starts_at) / 3600 end,
    coalesce(s.total_km, 0),
    coalesce(born.events, 0)
  from public.shifts s
  left join crew on crew.shift_id = s.id
  left join born on born.shift_id = s.id
  where s.shift_date between p_from and p_to;
$$;

-- A photo or a video has the date, place and shift of its event. Its person is who uploaded it.
create or replace function public.report_media_facts(p_from date, p_to date, p_with_vehicles boolean, p_with_media boolean)
returns setof public.report_fact
language sql
stable
security invoker
set search_path = public
as $$
  select
    m.id, m.id::text, true, f.event_id, f.day, f.clock, f.lead_id,
    array[m.uploaded_by], array[0::numeric], array[coalesce(pr.role, 'responder')],
    f.district, f.road, f.event_type, f.origin, f.status, f.vehicle_kinds, f.vehicle_counts, f.shift_kind, f.shift_vehicle,
    m.taken_when::text, m.mime_type like 'video/%', f.is_open, f.is_without_media,
    null::numeric, null::numeric, null::numeric, null::numeric, null::numeric
  from public.report_event_facts(p_from, p_to, p_with_vehicles, p_with_media) f
  join public.event_media m on m.event_id = f.event_id
  left join public.report_people_roles() pr on pr.user_id = m.uploaded_by;
$$;

-- ---------------------------------------------------------------------------
-- Conditions
-- ---------------------------------------------------------------------------

-- The small functions below that take a report_fact run once per record. They have no
-- search_path of their own, because Postgres then writes their body into the query, which is
-- several times faster. They run as the caller and name every function in full or use built-ins.

-- The well-formed conditions, at most 16 (8 of the report and 8 of the query). A name is replaced
-- by the ids of the people it fits. An unknown field, or a name that fits nobody, stops the query,
-- so a report never shows a wider count than it says.
create or replace function public.report_conditions(p_filters jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_kept jsonb := '[]'::jsonb;
  v_filter jsonb;
  v_field text;
  v_values text[];
  v_stranger text;
begin
  if p_filters is null then return v_kept; end if;
  if jsonb_typeof(p_filters) <> 'array' or jsonb_array_length(p_filters) > 16 then
    raise exception 'conditions are a list of up to 16' using errcode = '22023';
  end if;
  for v_filter in select f from jsonb_array_elements(p_filters) as f loop
    v_field := v_filter ->> 'field';
    if v_field is null or v_field <> all (array['type', 'district', 'road', 'vehicle_kind', 'origin', 'missing', 'cancelled',
        'shift_kind', 'shift_vehicle', 'lead', 'responder', 'person', 'role', 'weekday', 'hours'])
      or coalesce(v_filter ->> 'op', '') not in ('is', 'is_not')
      or jsonb_typeof(v_filter -> 'values') is distinct from 'array' then
      raise exception 'unknown condition' using errcode = '22023';
    end if;
    v_values := array(select left(v, 100) from jsonb_array_elements_text(v_filter -> 'values') as v where v is not null);
    if cardinality(v_values) not between 1 and 20
      or v_field = 'hours' and (cardinality(v_values) <> 2
        or exists (select 1 from unnest(v_values) as v where v !~ '^([01]\d|2[0-3]):[0-5]\d$')) then
      raise exception 'a condition without usable values' using errcode = '22023';
    end if;
    if v_field in ('lead', 'responder', 'person') then
      select name into v_stranger
      from unnest(v_values) as name
      where length(btrim(name)) < 2 or not exists (
        select 1 from public.profiles p where public.app_search_name_matches(concat_ws(' ', p.full_name, p.callsign), name))
      limit 1;
      if v_stranger is not null then
        raise exception 'nobody by this name: %', v_stranger using errcode = 'P0002';
      end if;
      v_values := array(
        select p.id::text
        from public.profiles p
        where exists (
          select 1 from unnest(v_values) as name
          where public.app_search_name_matches(concat_ws(' ', p.full_name, p.callsign), name)));
    end if;
    v_kept := v_kept || jsonb_build_object('field', v_field, 'op', v_filter ->> 'op', 'values', to_jsonb(v_values));
  end loop;
  return v_kept;
end;
$$;

-- Shifts have no district, road or event type. Such a condition skips them, and the app says so.
create or replace function public.report_condition_fits(p_source text, p_field text)
returns boolean
language sql
immutable
as $$
  select p_source <> 'shifts'
    or p_field not in ('type', 'district', 'road', 'vehicle_kind', 'origin', 'missing', 'cancelled');
$$;

-- p_night_end: when a report asks for hours that run past midnight, the hours after midnight belong
-- to the weekday before, as in the app's search. "Friday night" ends on Saturday morning.
create or replace function public.report_fact_meets(f public.report_fact, p_field text, p_values text[], p_night_end text)
returns boolean
language sql
immutable
as $$
  select coalesce(case p_field
    when 'type' then f.event_type = any (p_values)
    when 'district' then f.district = any (p_values)
    -- "4" is road 4 and not road 40. A road without a number is asked for by its name.
    when 'road' then exists (
      select 1 from unnest(p_values) as wanted
      where case when wanted ~ '\d'
        then substring(f.road from '\d+') = substring(wanted from '\d+')
        else f.road = wanted end)
    when 'vehicle_kind' then f.vehicle_kinds && p_values
    when 'origin' then f.origin = any (p_values)
    when 'missing' then ('documentation' = any (p_values) and f.is_open) or ('media' = any (p_values) and f.is_without_media)
    when 'cancelled' then f.status = 'cancelled'
    when 'shift_kind' then f.shift_kind = any (p_values)
    when 'shift_vehicle' then f.shift_vehicle = any (p_values)
    when 'lead' then f.lead_id::text = any (p_values)
    when 'responder' then f.people::text[] && p_values
    when 'person' then f.lead_id::text = any (p_values) or f.people::text[] && p_values
    when 'role' then f.people_roles && p_values
    when 'weekday' then extract(dow from f.day - case when f.clock <= p_night_end then 1 else 0 end)::int::text = any (p_values)
    when 'hours' then case when p_values[1] <= p_values[2]
      then f.clock between p_values[1] and p_values[2]
      else f.clock >= p_values[1] or f.clock <= p_values[2] end
  end, false);
$$;

-- Every record of one kind in the dates.
create or replace function public.report_facts(
  p_source text, p_from date, p_to date, p_with_vehicles boolean default true, p_with_media boolean default true
)
returns public.report_fact[]
language plpgsql
stable
security invoker
set search_path = public
as $$
begin
  return case p_source
    when 'events' then array(select f from public.report_event_facts(p_from, p_to, p_with_vehicles, p_with_media) as f)
    when 'shifts' then array(select f from public.report_shift_facts(p_from, p_to) as f)
    when 'media' then array(select f from public.report_media_facts(p_from, p_to, p_with_vehicles, p_with_media) as f)
  end;
end;
$$;

-- The records that meet every condition.
create or replace function public.report_facts_that_meet(p_facts public.report_fact[], p_source text, p_conditions jsonb)
returns public.report_fact[]
language plpgsql
immutable
set search_path = public
as $$
declare
  v_facts public.report_fact[] := p_facts;
  v_condition jsonb;
  v_field text;
  v_values text[];
  v_kinds text[];
  v_night_end text := (
    select max(c -> 'values' ->> 1) from jsonb_array_elements(p_conditions) as c
    where c ->> 'field' = 'hours' and c ->> 'op' = 'is' and c -> 'values' ->> 0 > c -> 'values' ->> 1);
begin
  -- Kinds of vehicles come last: they count only the vehicles of a row that counted before them.
  for v_condition in select c from jsonb_array_elements(p_conditions) as c order by c ->> 'field' = 'vehicle_kind' loop
    v_field := v_condition ->> 'field';
    continue when not public.report_condition_fits(p_source, v_field);
    v_values := array(select jsonb_array_elements_text(v_condition -> 'values'));
    if v_field = 'vehicle_kind' and v_kinds is null then
      v_facts := public.report_facts_marked_once(v_facts, null);
      v_kinds := '{}';
    end if;
    if v_condition ->> 'op' = 'is' or v_field = 'origin' then
      v_facts := array(
        select f::public.report_fact
        from unnest(v_facts) as f
        where public.report_fact_meets(f, v_field, v_values, v_night_end) = (v_condition ->> 'op' = 'is'));
    else
      -- An event opened twice is left out when either copy is what the report leaves out.
      v_facts := array(
        select f::public.report_fact
        from unnest(v_facts) as f
        where f.record_key not in (
            select g.record_key from unnest(v_facts) as g where public.report_fact_meets(g, v_field, v_values, v_night_end))
          -- Without a start time a record is neither at night nor not at night.
          and (v_field <> 'hours' or f.clock is not null));
    end if;
    if v_field = 'vehicle_kind' and v_condition ->> 'op' = 'is' then v_kinds := v_kinds || v_values; end if;
  end loop;
  return public.report_facts_marked_once(v_facts, nullif(v_kinds, '{}'));
end;
$$;

-- When only one row of an event opened twice is left, that row is the one that counts. When a
-- report asks for some kinds of vehicles (p_kinds), only those are counted.
create or replace function public.report_facts_marked_once(p_facts public.report_fact[], p_kinds text[])
returns public.report_fact[]
language sql
immutable
set search_path = public
as $$
  select array(
    select row(f.record_id, f.record_key,
      row_number() over (partition by f.record_key order by f.is_first desc, f.record_id) = 1,
      f.event_id, f.day, f.clock, f.lead_id, f.people, f.people_km, f.people_roles, f.district, f.road, f.event_type,
      f.origin, f.status, coalesce(kept.kinds, f.vehicle_kinds), coalesce(kept.counts, f.vehicle_counts), f.shift_kind, f.shift_vehicle,
      f.taken_when, f.is_video, f.is_open, f.is_without_media, coalesce(kept.total, f.vehicles), f.minutes, f.hours, f.km, f.events_count)::public.report_fact
    from unnest(p_facts) as f
    left join lateral (
      select array_agg(v.kind) as kinds, array_agg(case when f.is_first then v.quantity else 0 end) as counts,
        sum(case when f.is_first then v.quantity else 0 end) as total
      from unnest(f.vehicle_kinds, f.vehicle_counts) as v(kind, quantity)
      where v.kind = any (p_kinds)
    ) as kept on p_kinds is not null);
$$;

-- ---------------------------------------------------------------------------
-- Groups and measures
-- ---------------------------------------------------------------------------

-- Whether the "is" conditions on one field, if there are any, name this value. Two of them ask for
-- the people of both: the events of דנה and רון show the kilometres of each.
create or replace function public.report_asks_for(p_conditions jsonb, p_field text, p_value text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(bool_or((c -> 'values') ? p_value), true)
  from jsonb_array_elements(p_conditions) as c
  where c ->> 'op' = 'is' and c ->> 'field' = p_field;
$$;

-- The people a row may be about. "Only אחמ״שים" lists them and their kilometres, not
-- everyone who was at the event with them. Null means everybody.
create or replace function public.report_wanted_people(p_conditions jsonb)
returns uuid[]
language sql
stable
security invoker
set search_path = public
as $$
  select case when p_conditions @? '$[*] ? (@.op == "is" && (@.field == "responder" || @.field == "person" || @.field == "role"))' then array(
    select p.id
    from public.profiles p
    left join public.report_people_roles() pr on pr.user_id = p.id
    where public.report_asks_for(p_conditions, 'responder', p.id::text)
      and public.report_asks_for(p_conditions, 'person', p.id::text)
      and public.report_asks_for(p_conditions, 'role', coalesce(pr.role, 'responder'))
  ) end;
$$;

-- The row a record belongs to. An empty text is "not known", so nothing drops out of a total.
create or replace function public.report_fact_key(f public.report_fact, p_by text)
returns text
language sql
immutable
as $$
  select case p_by
    when 'none' then ''
    when 'day' then f.day::text
    when 'week' then (f.day - extract(dow from f.day)::int)::text
    when 'month' then to_char(f.day, 'YYYY-MM-01')
    when 'weekday' then extract(dow from f.day)::int::text
    when 'hour' then coalesce(left(f.clock, 2), '')
    when 'part_of_day' then case
      when f.clock is null then ''
      when f.clock < '06:00' then 'night'
      when f.clock < '12:00' then 'morning'
      when f.clock < '18:00' then 'noon'
      else 'evening' end
    when 'lead' then f.lead_id::text
    when 'district' then coalesce(f.district, '')
    when 'road' then coalesce(f.road, '')
    when 'type' then coalesce(f.event_type, '')
    when 'origin' then f.origin
    when 'status' then f.status
    when 'shift_kind' then coalesce(f.shift_kind, '')
    when 'shift_vehicle' then coalesce(f.shift_vehicle, '')
    when 'taken_when' then f.taken_when
  end;
$$;

-- The divisions in which one record may belong to several rows: its people and its vehicles.
create or replace function public.report_has_many_keys(p_by text)
returns boolean
language sql
immutable
as $$
  select p_by in ('responder', 'role', 'vehicle_kind');
$$;

create or replace function public.report_is_about_people(p_by text)
returns boolean
language sql
immutable
as $$
  select p_by in ('responder', 'role');
$$;

create or replace function public.report_fact_many_keys(f public.report_fact, p_by text, p_wanted uuid[])
returns text[]
language sql
immutable
as $$
  select case p_by
    when 'responder' then array(
      select distinct person::text from unnest(f.people) as person
      where p_wanted is null or person = any (p_wanted))
    when 'role' then array(
      select distinct crew.role from unnest(f.people, f.people_roles) as crew(person, role)
      where p_wanted is null or crew.person = any (p_wanted))
    else case when cardinality(f.vehicle_kinds) > 0 then f.vehicle_kinds else array[''] end
  end;
$$;

create or replace function public.report_measure_source(p_measure text)
returns text
language sql
immutable
as $$
  select case
    when p_measure in ('events', 'shift_events', 'open', 'cancelled', 'without_media', 'vehicles', 'event_km', 'volunteers', 'avg_minutes') then 'events'
    when p_measure in ('shifts', 'shift_hours', 'shift_km', 'events_per_shift') then 'shifts'
    when p_measure in ('media', 'photos', 'videos') then 'media'
  end;
$$;

-- Whether a record is counted by a measure at all, for the measures that count only some.
create or replace function public.report_measure_takes(f public.report_fact, p_measure text)
returns boolean
language sql
immutable
as $$
  select case p_measure
    when 'shift_events' then f.origin = 'shift'
    when 'open' then f.is_open
    when 'cancelled' then f.status = 'cancelled'
    when 'without_media' then f.is_without_media
    when 'avg_minutes' then f.minutes is not null
    when 'photos' then not f.is_video
    when 'videos' then f.is_video
    else true
  end;
$$;

create or replace function public.report_dimension_fits(p_by text, p_source text)
returns boolean
language sql
immutable
as $$
  select case
    when p_by in ('none', 'day', 'week', 'month', 'weekday', 'hour', 'part_of_day', 'responder', 'lead', 'role',
      'shift_kind', 'shift_vehicle') then true
    when p_by in ('district', 'road', 'type', 'origin', 'vehicle_kind', 'status') then p_source in ('events', 'media')
    when p_by = 'taken_when' then p_source = 'media'
    else false
  end;
$$;

-- The records of a measure, each with its rows. An event that was opened twice stays once in
-- every row: the row of is_first, or, where a record has several rows, one of its two copies.
create or replace function public.report_measured(
  p_facts public.report_fact[], p_measure text, p_by text, p_split text, p_wanted uuid[]
)
returns table (key text, part text, fact public.report_fact)
language sql
immutable
set search_path = public
as $$
  select distinct on (k.key, k.part, k.count_key) k.key, k.part, k.fact
  from (
    select keys.key, parts.part, f::public.report_fact as fact,
      -- Kilometres and volunteers are written on each copy, so both copies are read.
      case when p_measure in ('event_km', 'volunteers') then (f).record_id::text else (f).record_key end as count_key,
      (f).is_first as is_first
    from unnest(p_facts) as f
    cross join lateral unnest(case when public.report_has_many_keys(p_by)
      then public.report_fact_many_keys(f, p_by, p_wanted) else array[public.report_fact_key(f, p_by)] end) as keys(key)
    cross join lateral unnest(case when public.report_has_many_keys(p_split)
      then public.report_fact_many_keys(f, p_split, p_wanted) else array[public.report_fact_key(f, p_split)] end) as parts(part)
    where public.report_measure_takes(f, p_measure)
      and (p_measure in ('event_km', 'volunteers') or (f).is_first
        or public.report_is_about_people(p_by) or public.report_is_about_people(p_split)
        or (p_measure <> 'vehicles' and 'vehicle_kind' in (p_by, p_split)))
  ) as k
  order by k.key, k.part, k.count_key, k.is_first desc;
$$;

create or replace function public.report_vehicles_of(f public.report_fact, p_kind text)
returns numeric
language sql
immutable
set search_path = public
as $$
  select sum(v.quantity) from unnest(f.vehicle_kinds, f.vehicle_counts) as v(kind, quantity) where v.kind = p_kind;
$$;

-- The kilometres that a record adds to a row: of the row's person or role, or of everybody asked for.
create or replace function public.report_people_km(f public.report_fact, p_by text, p_key text, p_wanted uuid[])
returns numeric
language sql
immutable
set search_path = public
as $$
  select coalesce(sum(crew.km), 0)
  from unnest(f.people, f.people_km, f.people_roles) as crew(person, km, role)
  where (p_wanted is null or crew.person = any (p_wanted))
    and (p_by <> 'responder' or crew.person::text = p_key)
    and (p_by <> 'role' or crew.role = p_key);
$$;

create or replace function public.report_measure_values(
  p_facts public.report_fact[], p_measure text, p_by text, p_split text, p_wanted uuid[]
)
returns table (key text, part text, value numeric)
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_measure in ('event_km', 'volunteers') then
    -- Only the people of the row: one volunteer's kilometres, not the whole crew's.
    return query
    select m.key, m.part,
      case p_measure when 'volunteers' then count(distinct crew.person)::numeric else coalesce(sum(crew.km), 0) end
    from public.report_measured(p_facts, p_measure, p_by, p_split, p_wanted) as m
    cross join lateral unnest((m.fact).people, (m.fact).people_km, (m.fact).people_roles) as crew(person, km, role)
    where (p_wanted is null or crew.person = any (p_wanted))
      and (p_by <> 'responder' or crew.person::text = m.key)
      and (p_split <> 'responder' or crew.person::text = m.part)
      and (p_by <> 'role' or crew.role = m.key)
      and (p_split <> 'role' or crew.role = m.part)
    group by m.key, m.part;
    return;
  end if;

  return query
  select m.key, m.part,
    case p_measure
      when 'vehicles' then coalesce(sum(case
        when p_by = 'vehicle_kind' then public.report_vehicles_of(m.fact, m.key)
        when p_split = 'vehicle_kind' then public.report_vehicles_of(m.fact, m.part)
        else (m.fact).vehicles end), 0)
      when 'avg_minutes' then round(avg((m.fact).minutes))
      when 'shift_hours' then round(coalesce(sum((m.fact).hours), 0), 1)
      when 'shift_km' then round(sum((m.fact).km), 1)
      when 'events_per_shift' then round(avg((m.fact).events_count), 1)
      else count(*)::numeric
    end
  from public.report_measured(p_facts, p_measure, p_by, p_split, p_wanted) as m
  group by m.key, m.part;
end;
$$;

-- ---------------------------------------------------------------------------
-- What the app calls
-- ---------------------------------------------------------------------------

create or replace function public.report_day(p_query jsonb, p_key text)
returns date
language plpgsql
immutable
set search_path = public
as $$
begin
  if coalesce(p_query ->> p_key, '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'a query without dates' using errcode = '22023';
  end if;
  return (p_query ->> p_key)::date;
end;
$$;

-- Stops at a query that asks for something that is not on the lists.
create or replace function public.report_check_query(p_query jsonb)
returns void
language plpgsql
immutable
set search_path = public
as $$
declare
  v_by text := coalesce(p_query ->> 'by', 'none');
  v_split text := coalesce(p_query ->> 'split', 'none');
begin
  if coalesce(p_query ->> 'id', '') = '' then raise exception 'a query without an id' using errcode = '22023'; end if;
  if jsonb_typeof(p_query -> 'measures') is distinct from 'array' or jsonb_array_length(p_query -> 'measures') not between 1 and 8 then
    raise exception 'a query has 1 to 8 measures' using errcode = '22023';
  end if;
  if v_by in ('responder', 'role') and v_split in ('responder', 'role') then
    raise exception 'a person cannot be split by a person' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_query -> 'measures') as m
    where public.report_measure_source(m) is null
      or not public.report_dimension_fits(v_by, public.report_measure_source(m))
      or not public.report_dimension_fits(v_split, public.report_measure_source(m))
  ) then
    raise exception 'unknown measure or division' using errcode = '22023';
  end if;
end;
$$;

-- The answers to the queries of a report, by query id: cells of [row key, column key, measure,
-- value]. Totals also get the period before. Measures over the same records are computed
-- together, so the records are read once however many queries ask about them.
create or replace function public.report_compute(p_queries jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_answers jsonb := '{}'::jsonb;
  v_query jsonb;
  v_step record;
  v_facts public.report_fact[];
  v_kept public.report_fact[];
  v_wanted uuid[];
  v_conditions jsonb;
  v_read text;
  v_met text;
  v_cells jsonb;
  v_people uuid[] := '{}';
  -- True when any part of any query names them. Reading them for nothing is slow, never wrong.
  v_with_vehicles boolean := p_queries::text ~ '"(vehicles|vehicle_kind)"';
  v_with_media boolean := p_queries::text ~ '"(without_media|missing)"';
begin
  perform public.require_report_builder();
  if jsonb_typeof(p_queries) is distinct from 'array' or jsonb_array_length(p_queries) > 24 then
    raise exception 'a report has up to 24 queries' using errcode = '22023';
  end if;
  for v_query in select q from jsonb_array_elements(p_queries) as q loop
    perform public.report_check_query(v_query);
    if v_answers ? (v_query ->> 'id') then raise exception 'two queries with one id' using errcode = '22023'; end if;
    v_answers := v_answers || jsonb_build_object(v_query ->> 'id', jsonb_build_object('cells', '[]'::jsonb,
      'previous', case when jsonb_typeof(v_query -> 'previous') = 'object' then '[]'::jsonb end));
  end loop;

  for v_step in
    select q ->> 'id' as id, span.name as answer, m.measure, public.report_measure_source(m.measure) as source,
      public.report_day(span.dates, 'from') as from_day, public.report_day(span.dates, 'to') as to_day,
      coalesce(q -> 'filters', '[]'::jsonb) as filters, coalesce(q ->> 'by', 'none') as row_by, coalesce(q ->> 'split', 'none') as column_by
    from jsonb_array_elements(p_queries) as q
    cross join lateral jsonb_array_elements_text(q -> 'measures') as m(measure)
    cross join lateral (values ('cells', q), ('previous', q -> 'previous')) as span(name, dates)
    where jsonb_typeof(span.dates) = 'object'
    order by source, from_day, to_day, filters
  loop
    if v_read is distinct from concat_ws('|', v_step.source, v_step.from_day, v_step.to_day) then
      v_read := concat_ws('|', v_step.source, v_step.from_day, v_step.to_day);
      v_met := null;
      v_facts := public.report_facts(v_step.source, v_step.from_day, v_step.to_day, v_with_vehicles, v_with_media);
    end if;
    if v_met is distinct from v_step.filters::text then
      v_met := v_step.filters::text;
      v_conditions := public.report_conditions(v_step.filters);
      v_wanted := public.report_wanted_people(v_conditions);
      v_kept := public.report_facts_that_meet(v_facts, v_step.source, v_conditions);
    end if;
    select coalesce(jsonb_agg(jsonb_build_array(c.key, c.part, v_step.measure, c.value)), '[]'::jsonb),
      v_people || coalesce(array_agg(distinct case when v_step.row_by in ('responder', 'lead') then nullif(c.key, '')::uuid end), '{}')
        || coalesce(array_agg(distinct case when v_step.column_by in ('responder', 'lead') then nullif(c.part, '')::uuid end), '{}')
    into v_cells, v_people
    from public.report_measure_values(v_kept, v_step.measure, v_step.row_by, v_step.column_by, v_wanted) as c;
    v_answers := jsonb_set(v_answers, array[v_step.id, v_step.answer], (v_answers #> array[v_step.id, v_step.answer]) || v_cells);
  end loop;

  return jsonb_build_object(
    'answers', v_answers,
    'names', (
      select coalesce(jsonb_object_agg(p.id, jsonb_build_array(p.full_name, p.callsign)), '{}'::jsonb)
      from public.profiles p where p.id = any (v_people)));
end;
$$;

-- The records behind a number, or a list the report asked for, newest first. p_key and p_part
-- name the row and the column; without them it is every record of the query.
create or replace function public.report_records(
  p_query jsonb,
  p_source text,
  p_measure text default null,
  p_key text default null,
  p_part text default null,
  p_limit int default 100,
  p_offset int default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_by text := case when p_key is null then 'none' else coalesce(p_query ->> 'by', 'none') end;
  v_split text := case when p_part is null then 'none' else coalesce(p_query ->> 'split', 'none') end;
  v_conditions jsonb;
  v_measure text := coalesce(p_measure, p_source);
  v_asked text := p_query::text;
  v_wanted uuid[];
  -- The people whose kilometres are shown: the row's or the column's, whichever is about people.
  v_people_by text;
  v_people_key text;
  v_facts public.report_fact[];
  v_total int;
  v_records jsonb;
begin
  perform public.require_report_builder();
  if public.report_measure_source(v_measure) is distinct from p_source
    or not public.report_dimension_fits(v_by, p_source) or not public.report_dimension_fits(v_split, p_source) then
    raise exception 'unknown list' using errcode = '22023';
  end if;
  v_conditions := public.report_conditions(p_query -> 'filters');
  v_wanted := public.report_wanted_people(v_conditions);
  v_people_by := case when public.report_is_about_people(v_split) then v_split else v_by end;
  v_people_key := case when public.report_is_about_people(v_split) then p_part else p_key end;
  v_facts := array(
    select m.fact
    from public.report_measured(
      public.report_facts_that_meet(
        public.report_facts(p_source, public.report_day(p_query, 'from'), public.report_day(p_query, 'to'),
          p_source = 'events' or v_asked ~ 'vehicle', p_source = 'events' or v_asked ~ 'missing'), p_source, v_conditions),
      v_measure, v_by, v_split, v_wanted) as m
    where m.key = coalesce(p_key, '') and m.part = coalesce(p_part, '')
    order by (m.fact).day desc, (m.fact).clock desc nulls last, (m.fact).record_id);
  v_total := cardinality(v_facts);

  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id', f.record_id,
    'event_id', f.event_id,
    'date', f.day,
    'time', f.clock,
    'number', e.police_event_id,
    'location', e.location,
    'type', f.event_type,
    'road', f.road,
    'district', f.district,
    'lead', lead.full_name,
    'people', (select string_agg(p.full_name, ', ' order by p.full_name) from public.profiles p where p.id = any (f.people)),
    'role', case when p_source = 'media' then f.people_roles[1] end,
    'km', case p_source when 'events' then public.report_people_km(facts.fact, v_people_by, v_people_key, v_wanted) else f.km end,
    'vehicles', case 'vehicle_kind'
      when v_by then public.report_vehicles_of(facts.fact, p_key)
      when v_split then public.report_vehicles_of(facts.fact, p_part)
      else f.vehicles end,
    'media', case when p_source = 'events' then (select count(*) from public.event_media m where m.event_id = f.event_id) end,
    'origin', f.origin,
    'status', f.status,
    'hours', round(f.hours, 1),
    'kind', case p_source when 'shifts' then f.shift_kind when 'media' then case when f.is_video then 'video' else 'photo' end end,
    'vehicle', f.shift_vehicle,
    'events', f.events_count,
    'taken_when', f.taken_when
  )) order by facts.n), '[]'::jsonb)
  into v_records
  from (
    select n, v_facts[n] as fact
    from generate_series(greatest(p_offset, 0) + 1, least(v_total, greatest(p_offset, 0) + least(greatest(p_limit, 1), 1000))) as n
  ) as facts
  cross join lateral (select (facts.fact).*) as f
  left join public.events e on e.id = f.event_id
  left join public.profiles lead on lead.id = f.lead_id;

  return jsonb_build_object('total', v_total, 'records', v_records);
end;
$$;

-- ---------------------------------------------------------------------------
-- Saved reports
-- ---------------------------------------------------------------------------

-- The page and the queries are saved, never the numbers: whoever opens a report sees today's
-- numbers, with their own permissions.
create table if not exists public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 70),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 60000),
  page text not null check (char_length(page) between 1 and 200000),
  shared_with_all boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists saved_reports_owner_idx on public.saved_reports (owner_id, updated_at desc);

create table if not exists public.saved_report_shares (
  report_id uuid not null references public.saved_reports (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (report_id, user_id)
);
create index if not exists saved_report_shares_user_idx on public.saved_report_shares (user_id);

-- Definer, so the rules of the two tables do not call each other in a loop.
create or replace function public.owns_saved_report(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.saved_reports r where r.id = p_report_id and r.owner_id = auth.uid());
$$;

create or replace function public.is_saved_report_shared_with_me(p_report_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.saved_report_shares s where s.report_id = p_report_id and s.user_id = auth.uid());
$$;

-- True once the owner of a report is no longer a manager, or closed the account.
create or replace function public.is_saved_report_abandoned(p_owner_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (select 1 from public.user_roles ur where ur.user_id = p_owner_id and ur.role in ('admin', 'super_admin'));
$$;

create or replace function public.touch_saved_report()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.created_at := old.created_at;
  return new;
end;
$$;
drop trigger if exists saved_reports_touch on public.saved_reports;
create trigger saved_reports_touch before update on public.saved_reports
  for each row execute function public.touch_saved_report();

alter table public.saved_reports enable row level security;
alter table public.saved_report_shares enable row level security;

-- Being a manager is checked on every read, so who stops being one loses the reports at once.
drop policy if exists saved_reports_select on public.saved_reports;
create policy saved_reports_select on public.saved_reports for select to authenticated
  using ((select public.can_build_reports())
    and (owner_id = (select auth.uid()) or shared_with_all or public.is_saved_report_shared_with_me(id)));
drop policy if exists saved_reports_insert on public.saved_reports;
create policy saved_reports_insert on public.saved_reports for insert to authenticated
  with check ((select public.can_build_reports()) and owner_id = (select auth.uid()));
drop policy if exists saved_reports_update on public.saved_reports;
create policy saved_reports_update on public.saved_reports for update to authenticated
  using ((select public.can_build_reports()) and owner_id = (select auth.uid()))
  with check ((select public.can_build_reports()) and owner_id = (select auth.uid()));
drop policy if exists saved_reports_delete on public.saved_reports;
-- Whoever still sees a report of someone who is no longer a manager may remove it.
create policy saved_reports_delete on public.saved_reports for delete to authenticated
  using ((select public.can_build_reports()) and (owner_id = (select auth.uid()) or public.is_saved_report_abandoned(owner_id)));

drop policy if exists saved_report_shares_select on public.saved_report_shares;
create policy saved_report_shares_select on public.saved_report_shares for select to authenticated
  using ((select public.can_build_reports()) and (user_id = (select auth.uid()) or public.owns_saved_report(report_id)));
drop policy if exists saved_report_shares_insert on public.saved_report_shares;
create policy saved_report_shares_insert on public.saved_report_shares for insert to authenticated
  with check ((select public.can_build_reports()) and public.owns_saved_report(report_id) and user_id <> (select auth.uid()));
drop policy if exists saved_report_shares_delete on public.saved_report_shares;
create policy saved_report_shares_delete on public.saved_report_shares for delete to authenticated
  using ((select public.can_build_reports()) and public.owns_saved_report(report_id));

-- Demo accounts of the store reviews and people before their launch stay out, as everywhere.
drop policy if exists saved_reports_prelaunch_gate on public.saved_reports;
create policy saved_reports_prelaunch_gate on public.saved_reports as restrictive to authenticated
  using (not (select public.is_prelaunch_blocked_caller()) and not (select public.is_app_review_demo_caller()))
  with check (not (select public.is_prelaunch_blocked_caller()) and not (select public.is_app_review_demo_caller()));

drop policy if exists saved_report_shares_prelaunch_gate on public.saved_report_shares;
create policy saved_report_shares_prelaunch_gate on public.saved_report_shares as restrictive to authenticated
  using (not (select public.is_prelaunch_blocked_caller()) and not (select public.is_app_review_demo_caller()))
  with check (not (select public.is_prelaunch_blocked_caller()) and not (select public.is_app_review_demo_caller()));

-- ---------------------------------------------------------------------------
-- The log: requests in the reports chat, for the rate limit and the monthly ceiling
-- ---------------------------------------------------------------------------

-- A table of its own and not the search log, because every signed-in person may write there. Only
-- the server writes and reads this one.
create table if not exists public.report_chat_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  model text not null,
  outcome text not null check (outcome in ('answered', 'repaired', 'failed', 'refused', 'stopped')),
  input_tokens int not null default 0,
  cached_tokens int not null default 0,
  output_tokens int not null default 0,
  latency_ms int
);
create index if not exists report_chat_log_created_idx on public.report_chat_log (created_at desc);
create index if not exists report_chat_log_user_idx on public.report_chat_log (user_id, created_at desc);
alter table public.report_chat_log enable row level security;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on table public.saved_reports, public.saved_report_shares, public.report_chat_log from public, anon, authenticated;
grant select, delete on table public.saved_reports to authenticated;
grant insert (title, data, page, shared_with_all), update (title, data, page, shared_with_all) on table public.saved_reports to authenticated;
grant select, delete on table public.saved_report_shares to authenticated;
grant insert (report_id, user_id) on table public.saved_report_shares to authenticated;
grant all on table public.saved_reports, public.saved_report_shares, public.report_chat_log to service_role;

do $$
declare
  v_function text;
begin
  foreach v_function in array array[
    'can_build_reports()',
    'require_report_builder()',
    'report_people_roles()',
    'report_event_facts(date, date, boolean, boolean)',
    'report_shift_facts(date, date)',
    'report_media_facts(date, date, boolean, boolean)',
    'report_conditions(jsonb)',
    'report_condition_fits(text, text)',
    'report_fact_meets(public.report_fact, text, text[], text)',
    'report_facts(text, date, date, boolean, boolean)',
    'report_facts_that_meet(public.report_fact[], text, jsonb)',
    'report_facts_marked_once(public.report_fact[], text[])',
    'report_asks_for(jsonb, text, text)',
    'report_wanted_people(jsonb)',
    'report_fact_key(public.report_fact, text)',
    'report_has_many_keys(text)',
    'report_is_about_people(text)',
    'report_people_km(public.report_fact, text, text, uuid[])',
    'report_vehicles_of(public.report_fact, text)',
    'report_fact_many_keys(public.report_fact, text, uuid[])',
    'report_measure_source(text)',
    'report_measure_takes(public.report_fact, text)',
    'report_dimension_fits(text, text)',
    'report_measured(public.report_fact[], text, text, text, uuid[])',
    'report_measure_values(public.report_fact[], text, text, text, uuid[])',
    'report_day(jsonb, text)',
    'report_check_query(jsonb)',
    'report_compute(jsonb)',
    'report_records(jsonb, text, text, text, text, int, int)',
    'owns_saved_report(uuid)',
    'is_saved_report_shared_with_me(uuid)',
    'is_saved_report_abandoned(uuid)',
    'touch_saved_report()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', v_function);
    execute format('grant execute on function public.%s to authenticated', v_function);
  end loop;
end;
$$;

commit;

notify pgrst, 'reload schema';
