-- A מנהל and a מנהל־על can always work on a shift, and can reopen one its crew missed.
--
-- 1. Photos. The media policies let only the event's own crew write, so a manager could
--    save the report of a shift event but not add a photo to it. They now also accept
--    manager_may_write_shift_media(event): admin or super_admin, shift-born events only.
--    The rest stays: a photo belongs to whoever uploaded it, only that person changes or
--    deletes it, and a cancelled event takes no new files. super_admin can now also read
--    media; the read policies named admin and shift_lead only.
-- 2. New event and סימון כבוטל. The 30 days after the end do not stop a manager. The
--    opening time (30 minutes before the start) and the need for hours stay.
-- 3. Reopen for the crew. An admin may do it too, and it is accepted once the crew's 30
--    days have passed even when the shift is not closed, so events that were never filled
--    can still be filled.
-- Crew, shift leads and shift managers keep the rights they had.
--
-- Recreates, from their latest bodies, create_shift_event (20261210120000_shift_event_window.sql),
-- cancel_shift_event (20261210170000_cancel_shift_event.sql), reopen_shift_for_crew and
-- close_shift_reopen (20261220120000_shift_reopen_for_crew.sql), and the media policies
-- (20261122120000_shift_live_events.sql, 20260819101714_event_media_plates.sql,
-- 20260819120000_event_media.sql). The deploy replays those files on every run, so this
-- file runs after them. The next change to these objects must start from this file.
-- Idempotent.

create or replace function public.manages_every_shift()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select auth.uid() is not null
    and (
      public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'super_admin')
    );
$$;

revoke all on function public.manages_every_shift() from public, anon;
grant execute on function public.manages_every_shift() to authenticated;

create or replace function public.manager_may_write_shift_media(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.manages_every_shift()
    and exists (
      select 1
      from public.events e
      where e.id = p_event_id
        and e.origin = 'shift'
        and e.is_demo is not distinct from public.is_app_review_demo_caller()
    );
$$;

revoke all on function public.manager_may_write_shift_media(uuid) from public, anon;
grant execute on function public.manager_may_write_shift_media(uuid) to authenticated;

create or replace function public.manager_shift_event_window_open(p_shift_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.manages_every_shift()
    and exists (
      select 1
      from public.shifts s
      where s.id = p_shift_id
        and s.starts_at is not null
        and s.ends_at is not null
        and now() >= s.starts_at - interval '30 minutes'
    );
$$;

revoke all on function public.manager_shift_event_window_open(uuid) from public, anon, authenticated;

create or replace function public.shift_crew_days_passed(p_shift_id uuid)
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
      and case
        when s.ends_at is not null then now() >= s.ends_at + interval '30 days'
        else (timezone('Asia/Jerusalem', now()))::date > s.shift_date + 30
      end
  );
$$;

revoke all on function public.shift_crew_days_passed(uuid) from public, anon, authenticated;

create or replace function public.create_shift_event(
  p_shift_id uuid,
  p_event_type_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
  v_new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'אין הרשאה';
  end if;

  select * into v_shift from public.shifts where id = p_shift_id for update;
  if not found then
    raise exception 'אין הרשאה';
  end if;

  if not public.is_shift_unrestricted_user()
     and not public.is_assigned_to_shift(p_shift_id) then
    raise exception 'אין הרשאה';
  end if;

  if v_shift.starts_at is null then
    raise exception 'המשמרת אינה משמרת חיה.';
  end if;

  if not public.shift_event_window_open(p_shift_id)
     and not public.manager_shift_event_window_open(p_shift_id) then
    perform public.raise_crew_window_closed(p_shift_id);
  end if;

  if p_event_type_id is null
     or not exists (select 1 from public.event_types et where et.id = p_event_type_id) then
    raise exception 'סוג האירוע אינו קיים.';
  end if;

  if (select count(*) from public.events e where e.shift_id = p_shift_id)
     >= 100 then
    raise exception 'למשמרת אחת ניתן ליצור עד 100 אירועים.';
  end if;

  insert into public.events (
    shift_lead_id,
    event_date,
    event_type_id,
    status,
    origin,
    shift_id,
    is_demo,
    last_saved_by
  )
  values (
    v_shift.shift_lead_id,
    v_shift.shift_date,
    p_event_type_id,
    'in_progress',
    'shift',
    p_shift_id,
    v_shift.is_demo,
    auth.uid()
  )
  returning id into v_new_id;

  insert into public.event_responders (event_id, responder_id, status)
  select v_new_id, sr.responder_id, 'pending'::public.participation_status
  from public.shift_responders sr
  where sr.shift_id = p_shift_id;

  return v_new_id;
end;
$$;

revoke all on function public.create_shift_event(uuid, uuid) from public, anon;
grant execute on function public.create_shift_event(uuid, uuid) to authenticated;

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

  if not public.shift_event_window_open(v_event.shift_id)
     and not public.manager_shift_event_window_open(v_event.shift_id) then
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
  if not public.manages_every_shift() then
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
  -- After the crew's 30 days an unfinished shift can be reopened too: the crew missed it.
  if v_shift.status is distinct from 'closed'
     and not public.shift_reopen_active(p_shift_id)
     and not public.shift_crew_days_passed(p_shift_id) then
    raise exception 'ניתן לפתוח לתיעוד רק משמרת שנסגרה או שעברו 30 יום מסיומה.';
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
  if not public.manages_every_shift() then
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

drop policy if exists event_media_select on public.event_media;
create policy event_media_select on public.event_media
for select to authenticated
using (
  (
    public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'shift_lead')
    or public.is_assigned_to_event(event_id)
  )
);

drop policy if exists event_media_insert on public.event_media;
create policy event_media_insert on public.event_media
for insert to authenticated
with check (
  uploaded_by = auth.uid()
  and (
    (public.is_assigned_to_event(event_id) and public.crew_may_write_event(event_id))
    or public.manager_may_write_shift_media(event_id)
  )
);

drop policy if exists event_media_update on public.event_media;
create policy event_media_update on public.event_media
for update to authenticated
using (
  uploaded_by = auth.uid()
  and (
    (public.is_assigned_to_event(event_id) and public.crew_may_write_event(event_id))
    or public.manager_may_write_shift_media(event_id)
  )
)
with check (
  uploaded_by = auth.uid()
  and (
    (public.is_assigned_to_event(event_id) and public.crew_may_write_event(event_id))
    or public.manager_may_write_shift_media(event_id)
  )
);

drop policy if exists event_media_delete on public.event_media;
create policy event_media_delete on public.event_media
for delete to authenticated
using (
  uploaded_by = auth.uid()
  and (
    (public.is_assigned_to_event(event_id) and public.crew_may_write_event(event_id))
    or public.manager_may_write_shift_media(event_id)
  )
);

drop policy if exists event_media_plates_select on public.event_media_plates;
create policy event_media_plates_select on public.event_media_plates
for select to authenticated
using (
  exists (
    select 1
    from public.event_media m
    where m.id = event_media_plates.media_id
      and (
        public.has_role(auth.uid(), 'admin')
        or public.has_role(auth.uid(), 'super_admin')
        or public.has_role(auth.uid(), 'shift_lead')
        or public.is_assigned_to_event(m.event_id)
      )
  )
);

drop policy if exists event_media_plates_insert on public.event_media_plates;
create policy event_media_plates_insert on public.event_media_plates
for insert to authenticated
with check (
  exists (
    select 1
    from public.event_media m
    where m.id = event_media_plates.media_id
      and m.uploaded_by = auth.uid()
      and (
        public.is_assigned_to_event(m.event_id)
        or public.manager_may_write_shift_media(m.event_id)
      )
  )
);

drop policy if exists event_media_plates_delete on public.event_media_plates;
create policy event_media_plates_delete on public.event_media_plates
for delete to authenticated
using (
  exists (
    select 1
    from public.event_media m
    where m.id = event_media_plates.media_id
      and m.uploaded_by = auth.uid()
      and (
        public.is_assigned_to_event(m.event_id)
        or public.manager_may_write_shift_media(m.event_id)
      )
  )
);

drop policy if exists event_media_storage_select on storage.objects;
create policy event_media_storage_select on storage.objects
for select to authenticated
using (
  bucket_id = 'event-media'
  and (
    public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'shift_lead')
    or public.is_assigned_to_event(public.event_media_path_event_id(name))
  )
);

drop policy if exists event_media_storage_insert on storage.objects;
create policy event_media_storage_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'event-media'
  and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|mp4|mov|webm)$'
  and (
    (public.is_assigned_to_event(public.event_media_path_event_id(name)) and public.crew_may_write_event(public.event_media_path_event_id(name)))
    or public.manager_may_write_shift_media(public.event_media_path_event_id(name))
  )
  and exists (
    select 1 from public.events e
    where e.id = public.event_media_path_event_id(name)
      and e.is_cancelled is false
  )
);

drop policy if exists event_media_storage_delete on storage.objects;
create policy event_media_storage_delete on storage.objects
for delete to authenticated
using (
  bucket_id = 'event-media'
  and (
    (public.is_assigned_to_event(public.event_media_path_event_id(name)) and public.crew_may_write_event(public.event_media_path_event_id(name)))
    or public.manager_may_write_shift_media(public.event_media_path_event_id(name))
  )
  and (
    not exists (
      select 1 from public.event_media m where m.storage_path = name
    )
    or exists (
      select 1 from public.event_media m
      where m.storage_path = name
        and m.uploaded_by = auth.uid()
    )
  )
);
