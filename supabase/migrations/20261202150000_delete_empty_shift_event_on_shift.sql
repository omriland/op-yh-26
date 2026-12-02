-- A person on a shift may delete an empty event of that shift.
--
-- delete_empty_shift_event (20261122120000) refused every shift lead who is not
-- the shift's own lead, with 'אין הרשאה למחוק אירוע שנוצר על ידי אחמ״ש אחר.',
-- before it looked at whether the event was empty. A shift lead who is also on
-- the crew (roles can be combined) therefore could not delete an empty event
-- on the shift they are on. That delete is allowed.
--
-- Unchanged: the event must belong to a live shift and must be empty
-- (shift_born_event_is_empty). A shift lead who is neither on the crew nor the
-- shift's lead is still refused. Crew who are not leads still need the open
-- window, and still cannot delete a completed event. delete_event is unchanged,
-- so this does not let anyone delete a filled event or someone else's manual event.
--
-- Idempotent. The deploy workflow replays 20261122120000, which puts the old
-- body back, so this file has to run after that replay.

create or replace function public.delete_empty_shift_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_shift public.shifts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'אין הרשאה';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'אין הרשאה';
  end if;

  select * into v_shift from public.shifts where id = v_event.shift_id;
  if v_event.origin is distinct from 'shift' or not found or v_shift.starts_at is null then
    raise exception 'המשמרת אינה משמרת חיה.';
  end if;

  if not public.is_shift_unrestricted_user() then
    if not public.is_assigned_to_shift(v_shift.id) then
      raise exception 'אין הרשאה';
    end if;
    if not public.shift_open_for_crew(v_shift.id) then
      perform public.raise_crew_window_closed(v_shift.id);
    end if;
  end if;

  if public.has_role(auth.uid(), 'shift_lead')
     and not public.has_role(auth.uid(), 'admin')
     and not public.has_role(auth.uid(), 'super_admin')
     and v_shift.shift_lead_id is distinct from auth.uid()
     and not public.is_assigned_to_shift(v_shift.id) then
    raise exception 'אין הרשאה למחוק אירוע שנוצר על ידי אחמ״ש אחר.';
  end if;

  if v_event.status = 'done' and not public.is_shift_unrestricted_user() then
    raise exception 'לא ניתן למחוק אירוע שהושלם.';
  end if;

  if not public.shift_born_event_is_empty(p_event_id) then
    raise exception 'ניתן למחוק רק אירוע שעדיין לא הוזנו בו נתונים.';
  end if;

  delete from public.events where id = p_event_id;
end;
$$;

revoke all on function public.delete_empty_shift_event(uuid) from public, anon;
grant execute on function public.delete_empty_shift_event(uuid) to authenticated;
