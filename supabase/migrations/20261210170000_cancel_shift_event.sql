-- Mark an event born inside a shift as cancelled (בוטל) and logged (הושלם).
-- Any signed-in user may do it, not only crew, leads or admins, but only while the
-- shift's event window is open (shift_event_window_open: 30 minutes before the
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
-- App Review demo isolation: this function bypasses RLS and needs no assignment,
-- so it checks itself that the event's demo flag equals the caller's.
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
     or v_event.is_demo is distinct from public.is_app_review_demo_caller() then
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
