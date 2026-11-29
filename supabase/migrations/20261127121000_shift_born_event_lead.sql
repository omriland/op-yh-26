-- Crew can choose the אחמ״ש of a shift-born event while they fill it in.
--
-- 1. list_shift_lead_profiles also answers a caller who is on the crew of a
--    shift-born event, so the fill page can offer the same list as the regular
--    event form. The order is unchanged and the pre-launch check still comes
--    first. The list keeps to the caller's side of the App Review demo split, so
--    a demo crew account does not read the real leads and a real crew is not
--    offered a demo lead (guard_app_review_demo_link would refuse the save).
-- 2. guard_event_main_lead_change lets save_shift_born_event_fill move the main
--    אחמ״ש of a shift-born event (it stamps yahpaz.shift_born_lead_change for the
--    one event). Every other change of main אחמ״ש keeps today's rule.
-- 3. save_shift_born_event_fill takes an optional p_shift_lead_id (null = leave
--    unchanged). The old main becomes an אחמ״ש משני and the new main stops being
--    one, done by sync_event_main_and_auto_secondary exactly as for the regular form.
--
-- The parameter list grows, so the old 12-argument signature is dropped: two
-- overloads would make PostgREST calls ambiguous. Android calls this RPC by
-- argument name without the new argument, which the default covers.
--
-- Safe to run twice. The deploy workflow runs this file after every replay of
-- 20261122120000 and 20261029180000, which put the older bodies back.

create or replace function public.list_shift_lead_profiles()
returns table (id uuid, full_name text, callsign text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.is_prelaunch_blocked_caller() then
    return;
  end if;

  if not (
    public.has_role(auth.uid(), 'shift_lead')
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin')
    or exists (
      select 1
      from public.event_responders er
      join public.events e on e.id = er.event_id
      where er.responder_id = auth.uid()
        and e.origin = 'shift'
    )
  ) then
    return;
  end if;

  return query
  select p.id, p.full_name, p.callsign
  from public.profiles p
  where p.active
    and p.is_app_review_demo = public.is_app_review_demo_caller()
    and exists (
      select 1
      from public.user_roles ur
      where ur.user_id = p.id
        and ur.role = 'shift_lead'::public.app_role
    )
  order by p.full_name;
end;
$$;

revoke all on function public.list_shift_lead_profiles() from public;
grant execute on function public.list_shift_lead_profiles() to authenticated;

create or replace function public.guard_event_main_lead_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin boolean;
  v_create_transfer boolean;
  v_has_secondaries boolean;
  v_shift_born_fill boolean;
begin
  if old.shift_lead_id is not distinct from new.shift_lead_id then
    return new;
  end if;

  v_admin :=
    public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin');
  select exists (
    select 1 from public.event_secondary_leads s where s.event_id = new.id
  ) into v_has_secondaries;
  v_create_transfer :=
    auth.uid() is not null
    and auth.uid() = old.shift_lead_id
    and public.has_role(auth.uid(), 'shift_lead')
    and not v_has_secondaries;
  -- Null-safe: the setting is null on a connection that never set it, and a null
  -- here would make the test below null, which raises nothing.
  v_shift_born_fill :=
    new.origin is not distinct from 'shift'
    and current_setting('yahpaz.shift_born_lead_change', true) is not distinct from new.id::text;
  if not v_admin and not v_create_transfer and not v_shift_born_fill then
    raise exception 'רק מנהל יכול להחליף אחמ״ש ראשי.';
  end if;
  if not public.has_role(new.shift_lead_id, 'shift_lead') then
    raise exception 'אחמ״ש ראשי חייב להיות משתמש עם תפקיד אחמ״ש.';
  end if;
  return new;
end;
$$;

-- The chosen main אחמ״ש for a shift-born fill: null when nothing changes, the id
-- when it is valid. Stamps the guard's one-event exception for this transaction.
create or replace function public.checked_shift_born_lead_change(
  p_event_id uuid,
  p_current_lead_id uuid,
  p_chosen_lead_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_chosen_lead_id is null or p_chosen_lead_id is not distinct from p_current_lead_id then
    return null;
  end if;

  if not exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    where p.id = p_chosen_lead_id
      and p.active
      and ur.role = 'shift_lead'::public.app_role
  ) then
    raise exception 'האחמ״ש שנבחר אינו פעיל או אינו בעל תפקיד אחמ״ש.';
  end if;

  -- The old main becomes an אחמ״ש משני, which needs the role. A shift-born event
  -- copies the shift's lead, who may be an admin without it or have lost it.
  if not public.has_role(p_current_lead_id, 'shift_lead') then
    raise exception 'לאחמ״ש הנוכחי של האירוע אין תפקיד אחמ״ש, ולכן אי אפשר להחליף אותו כאן. בחרו אותו שוב או פנו למנהל.';
  end if;

  perform set_config('yahpaz.shift_born_lead_change', p_event_id::text, true);
  return p_chosen_lead_id;
end;
$$;

revoke all on function public.checked_shift_born_lead_change(uuid, uuid, uuid) from public, anon, authenticated;

drop function if exists public.save_shift_born_event_fill(
  uuid, timestamp with time zone, text, text, boolean, text, jsonb, boolean, uuid, text, jsonb, boolean
);

create or replace function public.save_shift_born_event_fill(
  p_event_id uuid,
  p_expected_updated_at timestamp with time zone,
  p_police_event_id text,
  p_treatment_detail text,
  p_emergency_means boolean,
  p_treatment_notes text,
  p_treated jsonb,
  p_complete boolean,
  p_road_id uuid default null::uuid,
  p_location text default null::text,
  p_plates jsonb default '[]'::jsonb,
  p_reopen boolean default false,
  p_shift_lead_id uuid default null::uuid
)
returns timestamp with time zone
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_is_lead boolean;
  v_updated int;
  v_row jsonb;
  v_location text := nullif(trim(coalesce(p_location, '')), '');
  v_place_kept boolean;
  v_sort int := 0;
  v_shift_is_live boolean;
  v_reopen boolean;
  v_new_lead uuid;
begin
  if auth.uid() is null then
    raise exception 'אין הרשאה';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found or v_event.origin is distinct from 'shift' then
    raise exception 'אין הרשאה';
  end if;

  v_is_lead := public.is_shift_unrestricted_user();

  select s.starts_at is not null into v_shift_is_live
  from public.shifts s
  where s.id = v_event.shift_id;
  v_shift_is_live := coalesce(v_shift_is_live, false);

  v_reopen := v_shift_is_live
    and p_reopen
    and not p_complete
    and v_event.status = 'done';

  if not v_is_lead then
    if not exists (
      select 1
      from public.event_responders er
      where er.event_id = p_event_id and er.responder_id = auth.uid()
    ) then
      raise exception 'אין הרשאה';
    end if;

    if v_shift_is_live then
      if not public.shift_open_for_crew(v_event.shift_id) then
        perform public.raise_crew_window_closed(v_event.shift_id);
      end if;
    else
      if exists (
        select 1
        from public.shifts s
        where s.id = v_event.shift_id
          and s.shift_date > (timezone('Asia/Jerusalem', now()))::date
      ) then
        raise exception 'ניתן לתעד החל מתאריך המשמרת.';
      end if;
      if v_event.status = 'done' then
        raise exception 'התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.';
      end if;
    end if;
  end if;

  if p_reopen and not v_reopen then
    raise exception 'לא ניתן לפתוח מחדש את האירוע.';
  end if;

  v_new_lead := public.checked_shift_born_lead_change(p_event_id, v_event.shift_lead_id, p_shift_lead_id);

  v_place_kept :=
    v_event.road_id is not distinct from p_road_id
    and v_event.location is not distinct from v_location;

  update public.events
  set
    shift_lead_id = coalesce(v_new_lead, shift_lead_id),
    police_event_id = nullif(trim(coalesce(p_police_event_id, '')), ''),
    treatment_detail = nullif(trim(coalesce(p_treatment_detail, '')), ''),
    emergency_means = coalesce(p_emergency_means, false),
    treatment_notes = nullif(trim(coalesce(p_treatment_notes, '')), ''),
    road_id = p_road_id,
    location = v_location,
    location_place_id = case when v_place_kept then location_place_id else null end,
    location_lat = case when v_place_kept then location_lat else null end,
    location_lng = case when v_place_kept then location_lng else null end,
    last_saved_by = auth.uid(),
    status = case
      when p_complete then 'done'::public.event_status
      when v_reopen then 'in_progress'::public.event_status
      else status
    end,
    updated_at = now()
  where id = p_event_id
    and updated_at = p_expected_updated_at;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'מישהו שמר לפניך — רעננו';
  end if;

  delete from public.event_treated_vehicles where event_id = p_event_id;

  if p_treated is not null then
    for v_row in select * from jsonb_array_elements(p_treated)
    loop
      if coalesce((v_row->>'quantity')::int, 0) > 0 and (v_row->>'vehicle_kind_id') is not null then
        insert into public.event_treated_vehicles (event_id, vehicle_kind_id, quantity)
        values (
          p_event_id,
          (v_row->>'vehicle_kind_id')::uuid,
          (v_row->>'quantity')::int
        );
      end if;
    end loop;
  end if;

  delete from public.event_treated_plates where event_id = p_event_id;

  if p_plates is not null then
    for v_row in select * from jsonb_array_elements(p_plates)
    loop
      if nullif(trim(coalesce(v_row->>'plate_number', '')), '') is not null then
        insert into public.event_treated_plates (
          event_id, plate_number, model, color, left_where, manufacturer, logo_slug, sort_order
        )
        values (
          p_event_id,
          trim(v_row->>'plate_number'),
          nullif(trim(coalesce(v_row->>'model', '')), ''),
          nullif(trim(coalesce(v_row->>'color', '')), ''),
          nullif(trim(coalesce(v_row->>'left_where', '')), ''),
          nullif(trim(coalesce(v_row->>'manufacturer', '')), ''),
          nullif(trim(coalesce(v_row->>'logo_slug', '')), ''),
          v_sort
        );
        v_sort := v_sort + 1;
      end if;
    end loop;
  end if;

  if p_complete then
    update public.event_responders
    set status = 'done', updated_at = now()
    where event_id = p_event_id;
  elsif v_reopen then
    update public.event_responders
    set status = 'pending', updated_at = now()
    where event_id = p_event_id;
  end if;

  return (select updated_at from public.events where id = p_event_id);
end;
$$;

revoke all on function public.save_shift_born_event_fill(
  uuid, timestamp with time zone, text, text, boolean, text, jsonb, boolean, uuid, text, jsonb, boolean, uuid
) from public, anon;
grant execute on function public.save_shift_born_event_fill(
  uuid, timestamp with time zone, text, text, boolean, text, jsonb, boolean, uuid, text, jsonb, boolean, uuid
) to authenticated;
