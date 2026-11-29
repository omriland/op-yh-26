-- אחמ״ש יכול למחוק משמרת שיצר, כל עוד אף מתנדב לא תיעד בה דבר. מנהל מוחק כמו קודם
-- (shifts_delete_admin לא משתנה).
--
-- 1. shifts.created_by: מי יצר את המשמרת. משמרות ישנות נשארות בלי ערך, ושם האחמ״ש
--    של המשמרת נחשב ליוצר.
-- 2. shift_has_responder_activity: האם מתנדב תיעד משהו במשמרת.
-- 3. delete_shift_as_lead: המחיקה עצמה, עם כל הבדיקות בשרת.
--
-- Idempotent: safe to run twice. Nothing here replaces a function that an older
-- migration owns, so a replay cannot put an old body back.

-- 1. Creator column. Added without a default first so existing rows stay null (a
--    default of auth.uid() would stamp every old shift with whoever runs this file).
alter table public.shifts
  add column if not exists created_by uuid references public.profiles (id) on delete set null;

alter table public.shifts
  alter column created_by set default auth.uid();

comment on column public.shifts.created_by is
  'Who created the shift. Null on shifts made before 2026-11-27: there shift_lead_id counts as the creator.';

-- The creator never changes after insert. A cascade from a deleted profile (SET NULL)
-- and the account-deletion routine are the only things allowed to touch it.
-- On old shifts (created_by null) shift_lead_id stands in for the creator, so it is
-- frozen too for everyone except admins: otherwise a lead could name themselves lead
-- of another lead's shift and then delete it. The web form never changes the lead
-- of an existing shift. A statement with no signed-in user (the SQL editor, the
-- service role) may still change the lead, so a repair by hand is not silently dropped.
create or replace function public.keep_shift_created_by()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_setting('yahpaz.deleting_account', true) = '1' or pg_trigger_depth() > 1 then
    return new;
  end if;
  new.created_by := old.created_by;
  if old.created_by is null
     and auth.uid() is not null
     and not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')) then
    new.shift_lead_id := old.shift_lead_id;
  end if;
  return new;
end;
$$;

revoke all on function public.keep_shift_created_by() from public, anon, authenticated;

drop trigger if exists shifts_keep_created_by on public.shifts;
create trigger shifts_keep_created_by
  before update on public.shifts
  for each row execute function public.keep_shift_created_by();

-- 2. Has a responder logged anything on this shift?
--    Counts as logged: either shift odometer reading; a shift-born event marked done or
--    not empty (fields, treated vehicles or plates, photos: shift_born_event_is_empty);
--    a responder row on a shift-born event that started, finished or holds any entered
--    data; a manual event linked through shift_events; a crew member other than the
--    creator being the last to save the shift form (their note or their event counts
--    would go with the shift).
--    Does NOT count: shift_event_type_counts and shift_treated_vehicle_counts on their
--    own. They only create empty event slots. vehicle_plate is ignored because a
--    trigger pre-fills it on insert.
create or replace function public.shift_has_responder_activity(p_shift_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (
      select 1
      from public.shifts s
      where s.id = p_shift_id
        and (s.odometer_start is not null or s.odometer_end is not null)
    )
    or exists (
      select 1
      from public.events e
      where e.shift_id = p_shift_id
        and e.origin = 'shift'
        and (
          e.status = 'done'
          or not public.shift_born_event_is_empty(e.id)
          or exists (
            select 1
            from public.event_responders er
            where er.event_id = e.id
              and (
                er.status in ('in_progress', 'done')
                or er.started_at is not null
                or er.ended_at is not null
                or er.total_km is not null
                or er.odometer_start is not null
                or er.odometer_end is not null
                or nullif(trim(coalesce(er.route, '')), '') is not null
                or nullif(trim(coalesce(er.treatment_detail, '')), '') is not null
                or nullif(trim(coalesce(er.treatment_notes, '')), '') is not null
                or er.emergency_means
              )
          )
        )
    )
    or exists (
      select 1
      from public.shift_events se
      join public.events e on e.id = se.event_id
      where se.shift_id = p_shift_id
        and e.origin = 'manual'
    )
    or exists (
      select 1
      from public.shifts s
      join public.shift_responders sr
        on sr.shift_id = s.id
       and sr.responder_id = s.last_saved_by
      where s.id = p_shift_id
        and s.last_saved_by is distinct from coalesce(s.created_by, s.shift_lead_id)
    );
$$;

revoke all on function public.shift_has_responder_activity(uuid) from public, anon, authenticated;

-- 3. Delete a shift as its creating lead. Events, their responders, treated vehicles
--    and plates, media rows, the crew, the counts and the shift_events links all go
--    with the shift through ON DELETE CASCADE; audit tables have no foreign key to
--    the shift or its events, and unit_event_ids is set to null.
--    Locks: the shift's events first, then the shift, the same order a crew save
--    takes them. Anything a crew member is saving at that moment (a field, a photo,
--    a treated vehicle) finishes before the check runs and then blocks the delete,
--    instead of being deleted with the shift.
--    The events are deleted one statement each: the locked-secondary-lead guard lets
--    a row go only while its own event is the one being deleted.
create or replace function public.delete_shift_as_lead(p_shift_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
  v_event_id uuid;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'shift_lead') then
    raise exception 'אין הרשאה';
  end if;

  perform 1 from public.events e where e.shift_id = p_shift_id order by e.id for update;

  select * into v_shift from public.shifts where id = p_shift_id for update;
  if not found then
    raise exception 'המשמרת אינה קיימת.';
  end if;

  if coalesce(v_shift.created_by, v_shift.shift_lead_id) is distinct from auth.uid() then
    raise exception 'אין הרשאה למחוק משמרת שנוצרה על ידי אחמ״ש אחר.';
  end if;

  -- An event added between the two locks above. With the shift locked no more can come.
  perform 1 from public.events e where e.shift_id = p_shift_id order by e.id for update;

  if public.shift_has_responder_activity(p_shift_id) then
    raise exception 'לא ניתן למחוק: כבר תועדו נתונים במשמרת';
  end if;

  for v_event_id in
    select e.id from public.events e where e.shift_id = p_shift_id order by e.id
  loop
    delete from public.events where id = v_event_id;
  end loop;

  delete from public.shifts where id = p_shift_id;
end;
$$;

revoke all on function public.delete_shift_as_lead(uuid) from public, anon;
grant execute on function public.delete_shift_as_lead(uuid) to authenticated;
