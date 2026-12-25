-- Smart search: conditions on events, combined freely in one search.
--
-- p_filter.conditions is a list of {field, op, values}. An event must meet every
-- condition; inside one condition any value is enough; is_not turns it around.
-- supabase/functions/_shared/smartSearchConditions.ts holds the same list of fields.
--
-- The rule of 20261108150000 stands: security invoker, so every row is read through
-- RLS and a search never returns an event the caller could not open. The list comes
-- from the browser and is untrusted: what is not understood is ignored.
-- app_search below is the body of 20261108150000 with a few additions, all about
-- v_conditions. Nothing replays the older file. Idempotent.

-- The well-formed conditions of a filter, at most 8.
create or replace function public.app_search_conditions(p_filter jsonb)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select case when jsonb_typeof(p_filter -> 'conditions') = 'array' then (
    select coalesce(jsonb_agg(kept.c order by kept.n), '[]'::jsonb)
    from (
      select x.c, x.n
      from jsonb_array_elements(p_filter -> 'conditions') with ordinality as x(c, n)
      where jsonb_typeof(x.c) = 'object'
        and case when jsonb_typeof(x.c -> 'values') = 'array'
          then jsonb_array_length(x.c -> 'values') between 1 and 20 else false end
        and x.c ->> 'op' in ('is', 'is_not', 'exactly', 'at_least', 'at_most')
        and x.c ->> 'field' in ('mine', 'lead', 'responder', 'origin', 'vehicle_kind', 'vehicle_count',
          'responder_count', 'km', 'missing', 'event_type', 'district', 'cancelled', 'weekday', 'hours', 'words')
        and (x.c ->> 'field' in ('vehicle_count', 'responder_count', 'km')) = (x.c ->> 'op' not in ('is', 'is_not'))
        and (x.c ->> 'field' <> 'cancelled' or x.c -> 'values' = '["yes"]')
      order by x.n
      limit 8
    ) as kept
  ) else '[]'::jsonb end;
$$;

-- A number against the number the person asked for.
create or replace function public.app_search_compare(p_value numeric, p_op text, p_wanted numeric)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case p_op
    when 'at_least' then p_value >= p_wanted
    when 'at_most' then p_value <= p_wanted
    else p_value = p_wanted
  end;
$$;

-- The day an event counts for: before the end of a night, it is the day the night began.
create or replace function public.app_search_night_day(p_day date, p_started timestamp, p_night_end text)
returns date
language sql
immutable
set search_path = public
as $$
  select case when to_char(p_started, 'HH24:MI') <= p_night_end then p_day - 1 else p_day end;
$$;

-- Every word of the name begins a word of the person's name or call sign: רון is not שרון.
-- A hyphen splits words; quote marks are left out, however they were typed.
create or replace function public.app_search_name_matches(p_person text, p_name text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(bool_and(
    strpos(' ' || lower(translate(public.app_search_strip_niqqud(p_person), '-־"״''׳', '  ')), ' ' || word) > 0), false)
  from regexp_split_to_table(
    btrim(lower(translate(public.app_search_strip_niqqud(p_name), '-־"״''׳', '  '))), '\s+') as word
  where word <> '';
$$;

-- Ids of the events in the date range that meet every condition, as the caller sees them.
create or replace function public.app_search_condition_events(p_conditions jsonb, p_from date, p_to date)
returns uuid[]
language plpgsql
stable
security invoker
set search_path = public
set plan_cache_mode = force_custom_plan
as $$
declare
  v_uid uuid := auth.uid();
  -- Kilometres are a lead's field; app_search says so to the volunteer, this keeps it true for direct calls.
  v_sees_km boolean := public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'shift_lead');
  v_ids uuid[];
  v_condition jsonb;
  v_field text;
  v_op text;
  v_values text[];
  v_number numeric;
  v_people uuid[];
  v_conditions jsonb := public.app_search_conditions(jsonb_build_object('conditions', p_conditions));
  v_night_end text;
begin
  -- A night runs past midnight: 01:30 on Sunday is Saturday night, for the dates and the weekday too.
  select c -> 'values' ->> 1 into v_night_end
  from jsonb_array_elements(v_conditions) as c
  where c ->> 'field' = 'hours' and c ->> 'op' = 'is' and c -> 'values' ->> 0 > c -> 'values' ->> 1
  limit 1;

  select coalesce(array_agg(e.id), '{}') into v_ids
  from public.events e
  where (p_from is null or public.app_search_night_day(e.event_date, e.started_at, v_night_end) >= p_from)
    and (p_to is null or public.app_search_night_day(e.event_date, e.started_at, v_night_end) <= p_to);

  for v_condition in select c from jsonb_array_elements(v_conditions) as c loop
    v_field := v_condition ->> 'field';
    v_op := v_condition ->> 'op';
    v_values := array(select left(v, 100) from jsonb_array_elements_text(v_condition -> 'values') as v);
    v_number := null;
    v_people := '{}';
    if not v_sees_km and v_field = 'missing' then v_values := array_remove(v_values, 'km'); end if;
    continue when cardinality(v_values) = 0 or (v_field = 'km' and not v_sees_km);

    if v_field in ('vehicle_count', 'responder_count', 'km') then
      continue when v_values[1] is null or v_values[1] !~ '^\d{1,5}(\.\d{1,2})?$';
      v_number := v_values[1]::numeric;
    elsif v_field = 'hours' then
      continue when cardinality(v_values) <> 2
        or exists (select 1 from unnest(v_values) as v where v is null or v !~ '^([01]\d|2[0-3]):[0-5]\d$');
    elsif v_field in ('lead', 'responder') then
      select coalesce(array_agg(p.id), '{}') into v_people
      from public.profiles p
      where exists (
        select 1 from unnest(v_values) as name
        where length(btrim(name)) > 1
          and public.app_search_name_matches(concat_ws(' ', p.full_name, p.callsign), name)
      );
    end if;

    select coalesce(array_agg(e.id), '{}') into v_ids
    from public.events e
    where e.id = any (v_ids)
      -- An event with no start time is neither at night nor not at night.
      and (v_field <> 'hours' or e.started_at is not null)
      and (v_op = 'is_not') <> coalesce(case v_field
        when 'mine' then
          ('responder' = any (v_values) and exists (
            select 1 from public.event_responders er where er.event_id = e.id and er.responder_id = v_uid))
          or ('lead' = any (v_values) and (e.shift_lead_id = v_uid or exists (
            select 1 from public.event_secondary_leads sl where sl.event_id = e.id and sl.user_id = v_uid)))
        when 'lead' then
          e.shift_lead_id = any (v_people) or exists (
            select 1 from public.event_secondary_leads sl where sl.event_id = e.id and sl.user_id = any (v_people))
        when 'responder' then exists (
          select 1 from public.event_responders er where er.event_id = e.id and er.responder_id = any (v_people))
        when 'origin' then
          (case when e.origin = 'shift' then 'shift' else 'regular' end) = any (v_values)
        when 'vehicle_kind' then exists (
          select 1
          from (
            select tv.vehicle_kind_id from public.event_treated_vehicles tv where tv.event_id = e.id
            union all
            select tv.vehicle_kind_id
            from public.event_responders er
            join public.event_treated_vehicles tv on tv.event_responder_id = er.id
            where er.event_id = e.id
          ) as treated
          join public.vehicle_kinds k on k.id = treated.vehicle_kind_id
          where k.name = any (v_values))
        when 'vehicle_count' then public.app_search_compare(greatest(
          (select coalesce(sum(treated.quantity), 0) from (
            select tv.quantity from public.event_treated_vehicles tv where tv.event_id = e.id
            union all
            select tv.quantity
            from public.event_responders er
            join public.event_treated_vehicles tv on tv.event_responder_id = er.id
            where er.event_id = e.id
          ) as treated),
          (select count(distinct treated.plate_digits) from (
            select tp.plate_digits from public.event_treated_plates tp where tp.event_id = e.id
            union all
            select tp.plate_digits
            from public.event_responders er
            join public.event_treated_plates tp on tp.event_responder_id = er.id
            where er.event_id = e.id
          ) as treated)
        ), v_op, v_number)
        when 'responder_count' then public.app_search_compare(
          (select count(*) from public.event_responders er where er.event_id = e.id), v_op, v_number)
        when 'km' then exists (
          select 1 from public.event_responders er
          where er.event_id = e.id and public.app_search_compare(er.total_km, v_op, v_number))
        -- "is" finds the gaps the events list marks: an event born from a shift owes only photos.
        -- is_not asks that the detail is really there, so those exemptions do not count.
        when 'missing' then
          ('photos' = any (v_values) and not exists (select 1 from public.event_media m where m.event_id = e.id))
          or ((e.origin <> 'shift' or v_op = 'is_not') and (
            ('km' = any (v_values) and (public.event_missing_lead_km(e.id) or (v_op = 'is_not' and not exists (
              select 1 from public.event_responders er where er.event_id = e.id and er.total_km is not null))))
            or ('responders' = any (v_values) and (not e.is_cancelled or v_op = 'is_not') and not exists (
              select 1 from public.event_responders er where er.event_id = e.id))
            or ('police_event_id' = any (v_values) and nullif(btrim(e.police_event_id), '') is null)
            or ('times' = any (v_values) and (e.started_at is null or e.ended_at is null))
            or ('location' = any (v_values) and nullif(btrim(e.location), '') is null)))
        when 'event_type' then exists (
          select 1 from public.event_types t where t.id = e.event_type_id and t.name = any (v_values))
        when 'district' then exists (
          select 1 from public.districts d where d.id = e.district_id and d.name = any (v_values))
        when 'cancelled' then e.is_cancelled
        when 'weekday' then extract(dow from public.app_search_night_day(e.event_date, e.started_at, v_night_end))::int::text = any (v_values)
        when 'hours' then case
          when v_values[1] <= v_values[2] then to_char(e.started_at, 'HH24:MI') between v_values[1] and v_values[2]
          else to_char(e.started_at, 'HH24:MI') >= v_values[1] or to_char(e.started_at, 'HH24:MI') <= v_values[2]
        end
        when 'words' then exists (
          select 1 from unnest(v_values) as phrase
          where cardinality(public.app_search_words(phrase)) > 0
            and public.smart_search_all_words_in(concat_ws(E'\n', e.location, e.treatment_detail, e.treatment_notes, e.notes,
              (select string_agg(concat_ws(E'\n', er.treatment_detail, er.treatment_notes), E'\n')
                from public.event_responders er where er.event_id = e.id)), public.app_search_words(phrase)))
      end, false);
  end loop;

  return v_ids;
end;
$$;

create or replace function public.app_search(
  p_filter jsonb,
  p_mode text default 'full',
  p_limit int default 200
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, extensions
set plan_cache_mode = force_custom_plan
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin');
  v_is_lead boolean := public.has_role(auth.uid(), 'shift_lead');
  v_suggest boolean := p_mode = 'suggest';
  v_limit int := case when p_mode = 'suggest' then 5 else greatest(1, least(coalesce(p_limit, 200), 5000)) end;
  v_people_limit int;
  v_damage constant text := 'נזק|פגיע|נפגע|פגוע';
  v_entity text := coalesce(public.smart_search_filter_string(p_filter, 'entity'), 'both');
  v_source text := coalesce(public.smart_search_filter_string(p_filter, 'source'), 'both');
  v_from date := public.smart_search_filter_date(p_filter, 'date_from');
  v_to date := public.smart_search_filter_date(p_filter, 'date_to');
  v_police_id text := public.smart_search_filter_string(p_filter, 'police_event_id');
  v_road text := public.smart_search_filter_string(p_filter, 'road');
  v_event_type text := public.smart_search_filter_string(p_filter, 'event_type');
  v_district text := public.smart_search_filter_string(p_filter, 'district');
  v_status text := public.smart_search_filter_string(p_filter, 'status');
  v_plate text := nullif(
    regexp_replace(coalesce(public.smart_search_filter_string(p_filter, 'plate'), ''), '\D', '', 'g'), '');
  v_location_words text[] := public.app_search_words(public.smart_search_filter_string(p_filter, 'location_text'));
  v_vehicle_words text[] := public.app_search_words(public.smart_search_filter_string(p_filter, 'vehicle_text'));
  v_person_words text[] := public.app_search_words(public.smart_search_filter_string(p_filter, 'person'));
  v_person_ids uuid[] := public.app_search_filter_uuids(p_filter, 'person_ids');
  v_text_words text[] := public.app_search_words(public.smart_search_filter_string(p_filter, 'text'));
  v_volunteer_status text := public.smart_search_filter_string(p_filter, 'volunteer_status');
  v_no_shift_from date := public.smart_search_filter_date(p_filter, 'no_shift_from');
  v_no_shift_to date := public.smart_search_filter_date(p_filter, 'no_shift_to');
  v_person_kinds text[] := case public.smart_search_filter_string(p_filter, 'person_role')
    when 'lead' then array['lead']
    when 'responder' then array['responder']
    else array['lead', 'responder']
  end;
  v_include_cancelled boolean := coalesce(p_filter -> 'include_cancelled' = 'true'::jsonb, false);
  v_damaged boolean := coalesce(p_filter -> 'damaged' = 'true'::jsonb, false);
  v_dropped text[] := '{}';
  v_conditions jsonb := public.app_search_conditions(p_filter);
  v_condition_events uuid[];
  v_people_words text[];
  v_people_only boolean;
  v_has_event_key boolean;
  v_person_hays text[] := '{}';
  v_events jsonb := '[]'::jsonb;
  v_people jsonb := '[]'::jsonb;
  v_short text;
begin
  if v_uid is null then
    return jsonb_build_object('events', '[]'::jsonb, 'people', '[]'::jsonb, 'dropped', '[]'::jsonb);
  end if;

  -- People-only keys for admins and shift leads; shift coverage follows shifts RLS.
  if not (v_is_admin or v_is_lead) then
    if v_volunteer_status is not null then
      v_dropped := v_dropped || 'volunteer_status'::text;
      v_volunteer_status := null;
    end if;
    if v_no_shift_from is not null or v_no_shift_to is not null then
      v_dropped := v_dropped || 'no_shift'::text;
      v_no_shift_from := null;
      v_no_shift_to := null;
    end if;
  end if;
  if v_volunteer_status is not null
    and v_volunteer_status <> all (enum_range(null::public.volunteer_status)::text[]) then
    v_volunteer_status := null;
  end if;
  if v_no_shift_from is not null and v_no_shift_to is null then v_no_shift_to := v_no_shift_from; end if;
  if v_no_shift_to is not null and v_no_shift_from is null then v_no_shift_from := v_no_shift_to; end if;

  -- Kilometres are a lead's field; a volunteer never sees them elsewhere in the app.
  -- The rest of a "missing" condition still counts.
  if not (v_is_admin or v_is_lead) and v_conditions @? '$[*] ? (@.field == "km" || (@.field == "missing" && @.values[*] == "km"))' then
    v_dropped := v_dropped || 'km'::text;
    v_conditions := (
      select coalesce(jsonb_agg(left_over.c), '[]'::jsonb)
      from (
        select case when c ->> 'field' = 'missing' then jsonb_set(c, '{values}', (c -> 'values') - 'km') else c end as c
        from jsonb_array_elements(v_conditions) as c
        where c ->> 'field' <> 'km'
      ) as left_over
      where jsonb_array_length(left_over.c -> 'values') > 0
    );
  end if;
  -- Asking for cancelled events shows them, though a plain search hides them.
  v_include_cancelled := v_include_cancelled or v_conditions @> '[{"field": "cancelled", "op": "is"}]';

  v_people_only := v_volunteer_status is not null or v_no_shift_from is not null;
  v_people_words := case when cardinality(v_person_words) > 0 then v_person_words else v_text_words end;
  v_has_event_key := v_from is not null or v_to is not null
    or v_police_id is not null or v_road is not null or cardinality(v_location_words) > 0
    or v_event_type is not null or v_district is not null or v_plate is not null
    or cardinality(v_vehicle_words) > 0 or cardinality(v_person_words) > 0
    or cardinality(v_person_ids) > 0
    or cardinality(v_text_words) > 0 or v_status is not null or v_damaged
    or jsonb_array_length(v_conditions) > 0;

  if v_entity <> 'people' and v_source <> 'archive' and v_has_event_key and not v_people_only then
    if cardinality(v_person_ids) = 0 and cardinality(v_person_words) > 0 then
      select coalesce(array_agg(concat_ws(' ', p.full_name, p.callsign)), '{}')
      into v_person_hays
      from public.profiles p
      where public.smart_search_all_words_in(concat_ws(' ', p.full_name, p.callsign), v_person_words);
    end if;

    if jsonb_array_length(v_conditions) > 0 then
      v_condition_events := public.app_search_condition_events(v_conditions, v_from, v_to);
    end if;

    with ev as (
      select
        e.id, e.event_date, e.created_at, e.police_event_id, e.location, e.shift_lead_id,
        e.treatment_detail, e.treatment_notes, e.notes,
        r.name as road_name, t.name as type_name, d.name as district_name
      from public.events e
      left join public.roads r on r.id = e.road_id
      left join public.event_types t on t.id = e.event_type_id
      left join public.districts d on d.id = e.district_id
      where (not e.is_demo or public.is_app_review_demo_caller())
        and (v_include_cancelled or not e.is_cancelled)
        -- With conditions, the dates were checked together with them: a night can end on the next day.
        and (v_condition_events is not null or v_from is null or e.event_date >= v_from)
        and (v_condition_events is not null or v_to is null or e.event_date <= v_to)
        and (v_condition_events is null or e.id = any (v_condition_events))
        and (v_police_id is null or public.smart_search_word_in(e.police_event_id, v_police_id))
        and (v_road is null or case
          when v_road ~ '^\d+$' then r.name ~ ('(^|\D)' || v_road || '(\D|$)')
          else public.smart_search_word_in(r.name, v_road)
        end)
        and (v_event_type is null or t.name = v_event_type)
        and (v_district is null or d.name = v_district)
        and (v_status is null or e.status::text = v_status)
        and public.smart_search_all_words_in(e.location, v_location_words)
    ),
    fields as (
      select ev.id as event_id, 10 as ord, 'police' as kind,
        'מספר אירוע ' || ev.police_event_id as label, ev.police_event_id as hay,
        null::text as digits, null::text as vehicle, null::uuid as person_id
      from ev
      where nullif(trim(ev.police_event_id), '') is not null

      union all
      select p.event_id, 20, 'plate',
        'לוחית ' || p.plate_number
          || coalesce(' · ' || nullif(concat_ws(' ', p.manufacturer, p.model), ''), ''),
        concat_ws(' ', p.plate_number, p.plate_digits, p.manufacturer, p.model, p.color),
        p.plate_digits,
        concat_ws(' ', p.manufacturer, p.model, p.color),
        null::uuid
      from (
        select ev.id as event_id, tp.plate_number, tp.plate_digits, tp.manufacturer, tp.model, tp.color
        from ev
        join public.event_treated_plates tp on tp.event_id = ev.id
        union all
        select ev.id, tp.plate_number, tp.plate_digits, tp.manufacturer, tp.model, tp.color
        from ev
        join public.event_responders er on er.event_id = ev.id
        join public.event_treated_plates tp on tp.event_responder_id = er.id
      ) as p

      union all
      select ev.id, 30, 'road',
        case when ev.road_name ~ '^כביש' then ev.road_name else 'כביש ' || ev.road_name end,
        ev.road_name, null, null, null
      from ev
      where ev.road_name is not null

      union all
      select ev.id, 40, 'location', 'מיקום: ' || ev.location, ev.location, null, null, null
      from ev
      where nullif(trim(ev.location), '') is not null

      union all
      select ev.id, 50, 'lead', 'אחמ״ש: ' || pr.full_name, concat_ws(' ', pr.full_name, pr.callsign), null, null, pr.id
      from ev
      join public.profiles pr on pr.id = ev.shift_lead_id

      union all
      select ev.id, 51, 'lead', 'אחמ״ש משני: ' || pr.full_name, concat_ws(' ', pr.full_name, pr.callsign), null, null, pr.id
      from ev
      join public.event_secondary_leads sl on sl.event_id = ev.id
      join public.profiles pr on pr.id = sl.user_id

      union all
      select ev.id, 52, 'responder', 'כונן: ' || pr.full_name, concat_ws(' ', pr.full_name, pr.callsign), null, null, pr.id
      from ev
      join public.event_responders er on er.event_id = ev.id
      join public.profiles pr on pr.id = er.responder_id

      union all
      select x.event_id, 60, 'treatment', 'טיפול: ' || left(regexp_replace(x.body, '\s+', ' ', 'g'), 40), x.body, null, null, null
      from (
        select ev.id as event_id, v.body
        from ev
        cross join lateral (values (ev.treatment_detail), (ev.treatment_notes), (ev.notes)) as v(body)
        union all
        select ev.id, v.body
        from ev
        join public.event_responders er on er.event_id = ev.id
        cross join lateral (values (er.treatment_detail), (er.treatment_notes)) as v(body)
      ) as x
      where nullif(trim(x.body), '') is not null
    ),
    marked as (
      select f.*,
        v_plate is not null and f.kind = 'plate' and f.digits like '%' || v_plate || '%' as plate_hit,
        cardinality(v_vehicle_words) > 0 and f.kind = 'plate' and 2 * (
          select count(*) from unnest(v_vehicle_words) as w where public.smart_search_word_in(f.vehicle, w)
        ) >= cardinality(v_vehicle_words) as vehicle_hit,
        f.kind = any (v_person_kinds) and (
          (cardinality(v_person_ids) > 0 and f.person_id = any (v_person_ids))
          or (cardinality(v_person_ids) = 0 and cardinality(v_person_words) > 0 and f.hay = any (v_person_hays))
        ) as person_hit,
        v_damaged and f.kind = 'treatment' and f.hay ~ v_damage as damage_hit
      from fields f
    ),
    per_event as (
      select m.event_id,
        bool_or(m.plate_hit) as plate_ok,
        bool_or(m.vehicle_hit) as vehicle_ok,
        bool_or(m.person_hit) as person_ok,
        cardinality(v_text_words) > 0
          and public.smart_search_all_words_in(string_agg(m.hay, E'\n'), v_text_words) as text_ok,
        bool_or(m.damage_hit) as damage_ok
      from marked m
      group by m.event_id
    ),
    matched as (
      select ev.*
      from ev
      left join per_event pe on pe.event_id = ev.id
      where (v_plate is null or pe.plate_ok)
        and (cardinality(v_vehicle_words) = 0 or pe.vehicle_ok)
        and (cardinality(v_person_words) = 0 and cardinality(v_person_ids) = 0 or pe.person_ok)
        and (cardinality(v_text_words) = 0 or pe.text_ok)
        and (not v_damaged or pe.damage_ok)
      order by ev.event_date desc, ev.created_at desc
      limit v_limit
    ),
    found as (
      select distinct on (k.event_id) k.event_id, k.label
      from (
        select m.event_id, m.ord, m.label,
          case
            when m.plate_hit then 1
            when v_police_id is not null and m.kind = 'police' then 2
            when m.person_hit then 3
            when m.vehicle_hit then 4
            when cardinality(v_text_words) > 0 and exists (
              select 1 from unnest(v_text_words) as w where public.smart_search_word_in(m.hay, w)
            ) then 5
            when cardinality(v_location_words) > 0 and m.kind = 'location' then 6
            when v_road is not null and m.kind = 'road' then 7
            when m.damage_hit then 8
          end as priority
        from marked m
        join matched on matched.id = m.event_id
        offset 0
      ) as k
      where k.priority is not null
      order by k.event_id, k.priority, k.ord, k.label
    )
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', matched.id,
          'found_by', coalesce(
            found.label,
            case when v_event_type is not null then 'סוג אירוע: ' || matched.type_name end,
            case when v_district is not null then 'מחוז: ' || matched.district_name end,
            'תאריך ' || to_char(matched.event_date, 'DD.MM.YYYY')
          )
        )
        order by matched.event_date desc, matched.created_at desc
      ),
      '[]'::jsonb
    )
    into v_events
    from matched
    left join found on found.event_id = matched.id;
  end if;

  v_people_limit := case when v_suggest then 5 else least(v_limit, 200) end;
  if v_entity <> 'events'
    and (cardinality(v_people_words) > 0 or cardinality(v_person_ids) > 0 or v_people_only) then
    -- One short word: a prefix of a name word or the callsign, so ד does not
    -- match every name that holds a ד.
    v_short := case
      when cardinality(v_people_words) = 1 and char_length(translate(v_people_words[1], '״"׳''', '')) <= 2
        then lower(translate(v_people_words[1], '״"׳''', ''))
    end;

    with candidates as (
      select p.*,
        concat_ws(' ', p.full_name, p.callsign) as name_hay,
        case when v_is_admin then concat_ws(' ', p.phone, regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), p.email) end as contact_hay
      from public.profiles p
      where p.deleted_at is null
        and (cardinality(v_person_ids) = 0 or p.id = any (v_person_ids))
        and (v_volunteer_status is null or p.volunteer_status::text = v_volunteer_status)
    ),
    matched as (
      select c.*,
        case
          when cardinality(v_people_words) = 0 or cardinality(v_person_ids) > 0 then null
          when v_short is not null then (' ' || lower(c.full_name)) like ('% ' || public.app_search_like_escape(v_short) || '%')
            or lower(c.callsign) like (public.app_search_like_escape(v_short) || '%')
          else public.smart_search_all_words_in(c.name_hay, v_people_words)
        end as name_ok,
        case
          when v_short is not null or cardinality(v_people_words) = 0 or cardinality(v_person_ids) > 0 then false
          else c.contact_hay is not null and public.smart_search_all_words_in(c.contact_hay, v_people_words)
        end as contact_ok,
        case
          when v_suggest and v_short is null and cardinality(v_people_words) = 1
            and char_length(v_people_words[1]) >= 3
            then extensions.word_similarity(lower(v_people_words[1]), lower(c.name_hay))
          else 0
        end as fuzzy
      from candidates c
    ),
    kept as (
      select m.*,
        -- Exact word first, then a word that starts with the query, then the rest,
        -- so בני ranks above names that only hold ני after a stripped prefix.
        case
          when cardinality(v_people_words) = 0 then 3
          when lower(m.callsign) = lower(array_to_string(v_people_words, ' '))
            or lower(m.full_name) = lower(array_to_string(v_people_words, ' ')) then 0
          when (' ' || lower(m.name_hay)) like ('% ' || public.app_search_like_escape(lower(v_people_words[1])) || '%') then 1
          when m.name_ok or m.contact_ok then 2
          else 3
        end as rank
      from matched m
      where (cardinality(v_people_words) = 0 or cardinality(v_person_ids) > 0
          or m.name_ok or m.contact_ok or m.fuzzy >= 0.5)
        and (v_no_shift_from is null or not exists (
          select 1
          from public.shifts s
          where s.shift_date between v_no_shift_from and v_no_shift_to
            and not s.is_demo
            and (s.shift_lead_id = m.id or exists (
              select 1 from public.shift_responders sr where sr.shift_id = s.id and sr.responder_id = m.id))
        ))
      order by rank, fuzzy desc, m.full_name
      limit v_people_limit
    )
    select coalesce(jsonb_agg(x.obj order by x.rank, x.fuzzy desc, x.full_name), '[]'::jsonb)
    into v_people
    from (
      select k.rank, k.fuzzy, k.full_name,
        jsonb_build_object(
          'id', k.id,
          'full_name', k.full_name,
          'callsign', k.callsign,
          'volunteer_status', k.volunteer_status::text,
          'found_by', case
            when cardinality(v_people_words) = 0 then null
            when public.smart_search_all_words_in(k.callsign, v_people_words) then 'או״ק ' || k.callsign
            when k.name_ok or k.fuzzy > 0 then null
            when public.smart_search_all_words_in(
              concat_ws(' ', k.phone, regexp_replace(coalesce(k.phone, ''), '\D', '', 'g')), v_people_words)
              then 'טלפון'
            else 'דוא״ל'
          end
        )
        || case when v_is_admin then jsonb_build_object(
          'phone', k.phone,
          'email', k.email,
          'highest_role', (
            select ur.role::text from public.user_roles ur
            where ur.user_id = k.id
            order by array_position(array['super_admin', 'admin', 'shift_lead', 'responder'], ur.role::text)
            limit 1),
          'last_active_at', (select la.last_active_at from public.admin_list_last_active() la where la.user_id = k.id)
        ) else '{}'::jsonb end
        || case when v_no_shift_from is not null then jsonb_build_object(
          'last_shift_date', (
            select max(s.shift_date) from public.shifts s
            where s.shift_date < v_no_shift_from and not s.is_demo
              and (s.shift_lead_id = k.id or exists (
                select 1 from public.shift_responders sr where sr.shift_id = s.id and sr.responder_id = k.id)))
        ) else '{}'::jsonb end as obj
      from kept k
    ) as x;
  end if;

  return jsonb_build_object('events', v_events, 'people', v_people, 'dropped', to_jsonb(v_dropped));
end;
$$;

revoke all on function public.app_search_conditions(jsonb) from public, anon;
revoke all on function public.app_search_compare(numeric, text, numeric) from public, anon;
revoke all on function public.app_search_night_day(date, timestamp, text) from public, anon;
revoke all on function public.app_search_name_matches(text, text) from public, anon;
revoke all on function public.app_search_condition_events(jsonb, date, date) from public, anon;
revoke all on function public.app_search(jsonb, text, int) from public, anon;
grant execute on function public.app_search_conditions(jsonb) to authenticated;
grant execute on function public.app_search_compare(numeric, text, numeric) to authenticated;
grant execute on function public.app_search_night_day(date, timestamp, text) to authenticated;
grant execute on function public.app_search_name_matches(text, text) to authenticated;
grant execute on function public.app_search_condition_events(jsonb, date, date) to authenticated;
grant execute on function public.app_search(jsonb, text, int) to authenticated;
