-- Reports in chat, faster on the real amount of data. Clicking a number of events opened a list that
-- took more than 8 seconds and failed. The answers do not change, only the way they are read.
--
-- It recreates report_event_facts of 20261229090000_report_builder.sql, so it always runs after
-- that file. Idempotent, in one transaction.

begin;

-- The rules of event_treated_vehicles and event_treated_plates look up the event and the caller again
-- for every single row, about a second for 1,500 rows. A manager may read all of them, so these two
-- check the caller once and read as definer. They keep the two limits that managers do have: the
-- demo account and the time before the launch. Whoever may not build reports gets nothing.
create or replace function public.report_treated_vehicles(p_from date, p_to date)
returns table (event_id uuid, kind text, quantity numeric)
language sql
stable
security definer
set search_path = public
as $$
  with ev as materialized (
    select e.id from public.events e
    where e.event_date between p_from and p_to
      and (select public.can_build_reports())
      and not (select public.is_prelaunch_blocked_caller())
      and e.is_demo = (select public.is_app_review_demo_caller())
  )
  -- Vehicles are written on the event itself or on one of its responders.
  select written.event_id, k.name, sum(written.quantity)::numeric
  from (
    select tv.event_id, tv.vehicle_kind_id, tv.quantity
    from public.event_treated_vehicles tv
    join ev on ev.id = tv.event_id
    union all
    select er.event_id, tv.vehicle_kind_id, tv.quantity
    from public.event_responders er
    join ev on ev.id = er.event_id
    join public.event_treated_vehicles tv on tv.event_responder_id = er.id
  ) as written
  join public.vehicle_kinds k on k.id = written.vehicle_kind_id
  group by written.event_id, k.name;
$$;

-- How many different plates each event has.
create or replace function public.report_treated_plates(p_from date, p_to date)
returns table (event_id uuid, quantity bigint)
language sql
stable
security definer
set search_path = public
as $$
  with ev as materialized (
    select e.id from public.events e
    where e.event_date between p_from and p_to
      and (select public.can_build_reports())
      and not (select public.is_prelaunch_blocked_caller())
      and e.is_demo = (select public.is_app_review_demo_caller())
  )
  select written.event_id, count(distinct written.plate_digits)
  from (
    select tp.event_id, tp.plate_digits
    from public.event_treated_plates tp
    join ev on ev.id = tp.event_id
    union all
    select er.event_id, tp.plate_digits
    from public.event_responders er
    join ev on ev.id = er.event_id
    join public.event_treated_plates tp on tp.event_responder_id = er.id
  ) as written
  group by written.event_id;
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
  crew as materialized (
    select er.event_id,
      array_agg(er.responder_id order by er.id) as people,
      -- Frozen kilometres wait for a decision and do not count, as in the fixed reports.
      array_agg(case when er.frozen_over_60km or er.frozen_suspicious_duplicate then 0 else coalesce(er.total_km, 0) end order by er.id) as km,
      array_agg(coalesce(pr.role, 'responder') order by er.id) as roles
    from public.event_responders er
    left join public.report_people_roles() pr on pr.user_id = er.responder_id
    where er.event_id = any (array(select ev.id from ev))
    group by er.event_id
  ),
  treated as materialized (
    select tv.event_id, sum(tv.quantity) as quantity, array_agg(tv.kind order by tv.kind) as names,
      array_agg(tv.quantity order by tv.kind) as counts
    from public.report_treated_vehicles(p_from, p_to) tv
    where p_with_vehicles
    group by tv.event_id
  ),
  plates as materialized (
    select tp.event_id, tp.quantity from public.report_treated_plates(p_from, p_to) tp where p_with_vehicles
  ),
  -- The photos are asked for by the ids of the events. Joined to them, they were read again for
  -- every event, and one click took longer than the 8 seconds a request may take.
  media_events as materialized (
    select distinct m.event_id from public.event_media m
    where p_with_media and m.event_id = any (array(select ev.id from ev))
  ),
  with_media as materialized (
    select distinct ev.event_key from ev join media_events on media_events.event_id = ev.id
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

revoke all on function public.report_treated_vehicles(date, date), public.report_treated_plates(date, date) from public, anon;
grant execute on function public.report_treated_vehicles(date, date), public.report_treated_plates(date, date) to authenticated;
revoke all on function public.report_event_facts(date, date, boolean, boolean) from public, anon;
grant execute on function public.report_event_facts(date, date, boolean, boolean) to authenticated;

commit;

notify pgrst, 'reload schema';
