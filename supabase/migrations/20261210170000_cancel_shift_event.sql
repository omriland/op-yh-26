-- Mark an event born inside a shift as cancelled (בוטל) and logged (הושלם).
-- Anyone who can see the shift may do it (crew assigned to it, shift leads, admins,
-- super admins: the shifts_select policy, same check as create_shift_event), but
-- only while the shift's event window is open (shift_event_window_open: 30 minutes before the
-- start until 30 days after the end, the window the crew can edit in).
-- Volunteers cannot update events directly (policy events_update_lead_admin), so
-- the write goes through this security definer function.
--
-- Refusals carry a stable code the web maps to a Hebrew message:
--   not_authenticated, event_not_found, shift_window_closed, treated_vehicles_exist.
-- Treated vehicles block it, like the form rule (CANCELLED_TREATED_BLOCK): the sum of
-- event_treated_vehicles.quantity for the event must be 0.
-- Already cancelled: succeeds and changes nothing. There is no undo here; clearing
-- stays with leads and admins through the event form.
-- The crew's participations become done too, as when a shift event is completed
-- (save_shift_born_event_fill), so nobody is left with a report to fill.
-- App Review demo isolation: this function bypasses RLS, and leads and admins
-- need no assignment, so it checks itself that the event's demo flag equals the caller's.
-- Shift-born events skip the done requirements (guard_event_done_requirements).
-- Idempotent: create or replace.

create or replace function public.cancel_shift_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found
     or v_event.origin is distinct from 'shift'
     or v_event.shift_id is null
     or v_event.is_demo is distinct from public.is_app_review_demo_caller()
     or not (
       public.is_shift_unrestricted_user()
       or public.is_assigned_to_shift(v_event.shift_id)
     ) then
    raise exception 'event_not_found';
  end if;

  if v_event.is_cancelled then
    return;
  end if;

  if not public.shift_event_window_open(v_event.shift_id) then
    raise exception 'shift_window_closed';
  end if;

  if exists (
    select 1
    from public.event_treated_vehicles tv
    where tv.event_id = p_event_id and tv.quantity > 0
  ) then
    raise exception 'treated_vehicles_exist';
  end if;

  update public.events
  set is_cancelled = true,
      status = 'done',
      last_saved_by = auth.uid(),
      updated_at = now()
  where id = p_event_id;

  update public.event_responders
  set status = 'done', updated_at = now()
  where event_id = p_event_id
    and status is distinct from 'done';
end;
$$;

revoke all on function public.cancel_shift_event(uuid) from public, anon;
grant execute on function public.cancel_shift_event(uuid) to authenticated;

-- Cancelled events stay cancelled. save_shift_born_event_fill (latest body:
-- 20261209130000_crew_shift_edit_30_days.sql) now raises event_cancelled when a
-- cancelled event is reopened or saved with treated vehicles. This is its only
-- change. reopen_responder_log already refuses shift events. The next change to
-- the function must start from this file, which runs after that one in the deploy.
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
  p_shift_lead_id uuid default null::uuid,
  p_on_site_patrol text default null::text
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
  v_on_site_patrol text;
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
      if exists (
        select 1
        from public.shifts s
        where s.id = v_event.shift_id
          and (timezone('Asia/Jerusalem', now()))::date > s.shift_date + 30
      ) then
        perform public.raise_crew_window_closed(v_event.shift_id);
      end if;
      if v_event.status = 'done' then
        raise exception 'התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.';
      end if;
    end if;
  end if;

  -- A cancelled event stays cancelled: no reopening and no treated vehicles.
  if v_event.is_cancelled
     and (
       p_reopen
       or exists (
         select 1
         from jsonb_array_elements(coalesce(p_treated, '[]'::jsonb)) t
         where coalesce((t->>'quantity')::int, 0) > 0
       )
     ) then
    raise exception 'event_cancelled';
  end if;

  if p_reopen and not v_reopen then
    raise exception 'לא ניתן לפתוח מחדש את האירוע.';
  end if;

  v_new_lead := public.checked_shift_born_lead_change(p_event_id, v_event.shift_lead_id, p_shift_lead_id);

  v_place_kept :=
    v_event.road_id is not distinct from p_road_id
    and v_event.location is not distinct from v_location;

  -- Null means the caller does not know the field (leave it). A string, including
  -- empty, is what the report form is holding now.
  v_on_site_patrol := case
    when p_on_site_patrol is null then v_event.on_site_patrol
    else nullif(left(btrim(p_on_site_patrol), 16), '')
  end;

  update public.events
  set
    shift_lead_id = coalesce(v_new_lead, shift_lead_id),
    police_event_id = nullif(trim(coalesce(p_police_event_id, '')), ''),
    treatment_detail = nullif(trim(coalesce(p_treatment_detail, '')), ''),
    emergency_means = coalesce(p_emergency_means, false),
    treatment_notes = nullif(trim(coalesce(p_treatment_notes, '')), ''),
    road_id = p_road_id,
    location = v_location,
    on_site_patrol = v_on_site_patrol,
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
  uuid, timestamp with time zone, text, text, boolean, text, jsonb, boolean, uuid, text, jsonb, boolean, uuid, text
) from public, anon;
grant execute on function public.save_shift_born_event_fill(
  uuid, timestamp with time zone, text, text, boolean, text, jsonb, boolean, uuid, text, jsonb, boolean, uuid, text
) to authenticated;
