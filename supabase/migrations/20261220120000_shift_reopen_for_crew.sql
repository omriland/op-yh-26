-- A super admin reopens a finished shift (stamp נסגרה) for logging.
--
-- A shift is never closed by hand: shifts.status is worked out from the odometers and
-- the events. So the reopen is a window for the crew, stored on the shift:
--   crew_reopened_until  the window ends here (null: never reopened)
--   crew_reopened_by     the super admin who pressed it
--   crew_reopened_at     when
-- While the window is open the crew has the rights it has in the first 30 days, and the
-- later of the normal end and the window end counts:
--   shift_open_for_crew, shift_event_window_open   a shift with hours stays open past
--                                                  ends_at + 30 days.
--   can_edit_shift_as_assigned, crew_may_write_event   a shift without hours stays open
--                                                  past shift_date + 30.
--   save_shift_born_event_fill                     on a shift without hours, crew may
--                                                  edit a done event and reopen it, and
--                                                  the 30-day refusal is lifted.
-- create_shift_event, cancel_shift_event, delete_empty_shift_event and
-- sync_shift_born_events call those helpers, so they follow the window without a change.
--
-- reopen_shift_for_crew(shift, days, events) and close_shift_reopen(shift) are super
-- admin only. The first refuses a shift that is not closed, and puts the listed done
-- events (not cancelled) back to in progress with their crew rows pending, as a reopen
-- through save_shift_born_event_fill does. Nothing else on the shift or the events is
-- changed: odometers, notes, hours, crew and every other event stay as they are.
-- The crew can update their own shift row, so a trigger refuses any change of the three
-- columns that does not come from these two functions (the service role and migrations
-- pass; the anonymous role never does).
-- close_shift_reopen only ends the window: it does not record who closed it, and events
-- that were put back to in progress stay in progress.
--
-- Recreates, from their latest bodies, shift_open_for_crew and shift_event_window_open
-- (20261210120000_shift_event_window.sql), can_edit_shift_as_assigned and
-- crew_may_write_event (20261209130000_crew_shift_edit_30_days.sql) and
-- save_shift_born_event_fill (20261210170000_cancel_shift_event.sql). The deploy replays
-- older bodies of these on every run, so this file runs after the cancel step. It
-- recreates none of the six functions of the shift manager powers step, which stays last.
-- The next change to these functions must start from this file.
-- Idempotent.

alter table public.shifts
  add column if not exists crew_reopened_until timestamptz,
  add column if not exists crew_reopened_by uuid,
  add column if not exists crew_reopened_at timestamptz;

comment on column public.shifts.crew_reopened_until is
  'A super admin reopened the shift for the crew until this moment. Set only by reopen_shift_for_crew and close_shift_reopen.';

create or replace function public.shift_reopen_active(p_shift_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shifts s
    where s.id = p_shift_id
      and s.crew_reopened_until is not null
      and now() < s.crew_reopened_until
  );
$$;

revoke all on function public.shift_reopen_active(uuid) from public, anon, authenticated;

create or replace function public.guard_shift_crew_reopen()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.crew_reopened_until is not distinct from old.crew_reopened_until
       and new.crew_reopened_by is not distinct from old.crew_reopened_by
       and new.crew_reopened_at is not distinct from old.crew_reopened_at then
      return new;
    end if;
  elsif new.crew_reopened_until is null
        and new.crew_reopened_by is null
        and new.crew_reopened_at is null then
    return new;
  end if;

  if current_setting('yahpaz.shift_reopen_rpc', true) = '1'
     or (auth.uid() is null and coalesce(auth.role(), '') <> 'anon') then
    return new;
  end if;

  raise exception 'אין הרשאה';
end;
$$;

revoke all on function public.guard_shift_crew_reopen() from public;

drop trigger if exists guard_shift_crew_reopen on public.shifts;
create trigger guard_shift_crew_reopen
before insert or update on public.shifts
for each row
execute function public.guard_shift_crew_reopen();

create or replace function public.shift_open_for_crew(p_shift_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and public.is_assigned_to_shift(p_shift_id)
    and exists (
      select 1
      from public.shifts s
      where s.id = p_shift_id
        and s.starts_at is not null
        and now() >= s.starts_at - interval '30 minutes'
        and (
          now() < s.ends_at + interval '30 days'
          or (s.crew_reopened_until is not null and now() < s.crew_reopened_until)
        )
    );
$$;

create or replace function public.shift_event_window_open(p_shift_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shifts s
    where s.id = p_shift_id
      and s.starts_at is not null
      and s.ends_at is not null
      and now() >= s.starts_at - interval '30 minutes'
      and (
        now() < s.ends_at + interval '30 days'
        or (s.crew_reopened_until is not null and now() < s.crew_reopened_until)
      )
  );
$$;

revoke all on function public.shift_event_window_open(uuid) from public, anon, authenticated;

create or replace function public.can_edit_shift_as_assigned(p_shift_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shifts s
    where s.id = p_shift_id
      and public.is_assigned_to_shift(p_shift_id)
      and (
        (s.starts_at is null
          and s.shift_date <= (timezone('Asia/Jerusalem', now()))::date
          and (
            (timezone('Asia/Jerusalem', now()))::date <= s.shift_date + 30
            or (s.crew_reopened_until is not null and now() < s.crew_reopened_until)
          ))
        or (s.starts_at is not null and public.shift_open_for_crew(s.id))
      )
  );
$$;

create or replace function public.crew_may_write_event(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_shift_unrestricted_user()
    or not exists (
      select 1
      from public.events e
      join public.shifts s on s.id = e.shift_id
      where e.id = p_event_id
    )
    or exists (
      select 1
      from public.events e
      join public.shifts s on s.id = e.shift_id
      where e.id = p_event_id
        and s.starts_at is null
        and (
          (timezone('Asia/Jerusalem', now()))::date <= s.shift_date + 30
          or (s.crew_reopened_until is not null and now() < s.crew_reopened_until)
        )
    )
    or exists (
      select 1
      from public.events e
      where e.id = p_event_id and public.shift_open_for_crew(e.shift_id)
    );
$$;

revoke all on function public.crew_may_write_event(uuid) from public, anon;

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
  v_window_reopened boolean;
begin
  if auth.uid() is null then
    raise exception 'אין הרשאה';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found or v_event.origin is distinct from 'shift' then
    raise exception 'אין הרשאה';
  end if;

  v_is_lead := public.is_shift_unrestricted_user();

  select s.starts_at is not null, public.shift_reopen_active(s.id)
    into v_shift_is_live, v_window_reopened
  from public.shifts s
  where s.id = v_event.shift_id;
  v_shift_is_live := coalesce(v_shift_is_live, false);
  v_window_reopened := coalesce(v_window_reopened, false);

  v_reopen := (v_shift_is_live or v_window_reopened)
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
      if not v_window_reopened
         and exists (
           select 1
           from public.shifts s
           where s.id = v_event.shift_id
             and (timezone('Asia/Jerusalem', now()))::date > s.shift_date + 30
         ) then
        perform public.raise_crew_window_closed(v_event.shift_id);
      end if;
      if v_event.status = 'done' and not v_window_reopened then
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

create or replace function public.reopen_shift_for_crew(
  p_shift_id uuid,
  p_days integer default 7,
  p_event_ids uuid[] default '{}'::uuid[]
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
  v_event public.events%rowtype;
  v_event_id uuid;
  v_until timestamptz;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'super_admin') then
    raise exception 'אין הרשאה';
  end if;

  if p_days is null or p_days < 1 or p_days > 30 then
    raise exception 'מספר הימים חייב להיות בין 1 ל־30.';
  end if;

  -- Events first, then the shift: a crew save locks an event and its status trigger then
  -- updates the shift, so this is the same order and two calls cannot wait on each other.
  perform e.id
  from public.events e
  where e.id = any (coalesce(p_event_ids, '{}'::uuid[]))
  order by e.id
  for update;

  select * into v_shift from public.shifts where id = p_shift_id for update;
  if not found or v_shift.is_demo is distinct from public.is_app_review_demo_caller() then
    raise exception 'המשמרת אינה קיימת.';
  end if;

  -- Reopening events makes the status trigger move the stamp off closed, so a shift whose
  -- window is still open can be reopened again (a second press replaces the date).
  if v_shift.status is distinct from 'closed' and not public.shift_reopen_active(p_shift_id) then
    raise exception 'ניתן לפתוח לתיעוד רק משמרת שנסגרה.';
  end if;

  for v_event_id in
    select distinct e from unnest(coalesce(p_event_ids, '{}'::uuid[])) as e
  loop
    select * into v_event from public.events where id = v_event_id;
    if not found
       or v_event.origin is distinct from 'shift'
       or v_event.shift_id is distinct from p_shift_id then
      raise exception 'האירוע אינו שייך למשמרת.';
    end if;
    if v_event.is_cancelled then
      raise exception 'לא ניתן לפתוח מחדש אירוע שסומן כבוטל.';
    end if;
    if v_event.status is distinct from 'done' then
      raise exception 'האירוע עוד לא הושלם.';
    end if;
  end loop;

  v_until := now() + make_interval(days => p_days);

  perform set_config('yahpaz.shift_reopen_rpc', '1', true);
  update public.shifts
  set crew_reopened_until = v_until,
      crew_reopened_by = auth.uid(),
      crew_reopened_at = now()
  where id = p_shift_id;
  perform set_config('yahpaz.shift_reopen_rpc', '', true);

  if coalesce(array_length(p_event_ids, 1), 0) > 0 then
    -- Putting an event back to in progress is not an אחמ״ש edit: without this a super admin
    -- who is also a shift lead would be locked in as אחמ״ש משני on every reopened event.
    perform set_config('yahpaz.skip_auto_secondary', '1', true);
    update public.events
    set status = 'in_progress',
        last_saved_by = auth.uid(),
        updated_at = now()
    where id = any (p_event_ids);

    update public.event_responders
    set status = 'pending', updated_at = now()
    where event_id = any (p_event_ids);
  end if;

  return v_until;
end;
$$;

revoke all on function public.reopen_shift_for_crew(uuid, integer, uuid[]) from public, anon;
grant execute on function public.reopen_shift_for_crew(uuid, integer, uuid[]) to authenticated;

create or replace function public.close_shift_reopen(p_shift_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'super_admin') then
    raise exception 'אין הרשאה';
  end if;

  select * into v_shift from public.shifts where id = p_shift_id for update;
  if not found or v_shift.is_demo is distinct from public.is_app_review_demo_caller() then
    raise exception 'המשמרת אינה קיימת.';
  end if;

  perform set_config('yahpaz.shift_reopen_rpc', '1', true);
  update public.shifts
  set crew_reopened_until = now()
  where id = p_shift_id
    and crew_reopened_until is not null
    and crew_reopened_until > now();
  perform set_config('yahpaz.shift_reopen_rpc', '', true);
end;
$$;

revoke all on function public.close_shift_reopen(uuid) from public, anon;
grant execute on function public.close_shift_reopen(uuid) to authenticated;
