-- The "new event" option inside a shift opens 30 minutes before the shift starts
-- and stays open until 30 days after it ends. It applies to everyone who may add
-- an event: crew assigned to the shift, shift leads, admins and super admins.
-- A shift without hours never opens.
--
-- Recreates two functions from their latest bodies and adds one helper:
--   shift_open_for_crew       starts 30 minutes before starts_at instead of at it.
--                             Side effect, on purpose: in those 30 minutes the crew
--                             can also edit, fill and delete an empty event they add
--                             (crew_may_write_event, can_edit_shift_as_assigned,
--                             delete_empty_shift_event, sync_shift_born_events,
--                             save_shift_born_event_fill all call it).
--   shift_event_window_open   new: starts_at - 30 minutes <= now < ends_at + 30 days,
--                             no assignment check.
--   create_shift_event        every caller, shift leads and admins included, is
--                             refused outside that window with the same message as
--                             before (raise_crew_window_closed). Everything else
--                             is unchanged: the no-hours refusal, the assignment
--                             rule for crew, the 100-event limit, return type, grants.
--
-- The deploy's live-shift replay restores the older bodies, so this file must now
-- run last, after 20261209130000_crew_shift_edit_30_days.sql. The next change to
-- these functions must start from this file.
-- Idempotent: every statement is create or replace.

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
        and now() < s.ends_at + interval '30 days'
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
      and now() < s.ends_at + interval '30 days'
  );
$$;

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

  if not public.shift_event_window_open(p_shift_id) then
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

revoke all on function public.shift_event_window_open(uuid) from public, anon;
grant execute on function public.shift_event_window_open(uuid) to authenticated;
