-- A lead (main or secondary) can join their own event as a responder.
--
-- 1. enforce_lead_not_responder: no client can make one person both a lead (main
--    or secondary) and a responder on the same event. It checks only the row
--    being written, so a plain update of an old event that already breaks the
--    rule still saves. An upsert (insert ... on conflict do update) of an old
--    violating row is refused, because the insert is checked before the conflict
--    is found. Shift-born events (events.origin = 'shift') are exempt: the rule
--    does not run on any of the three tables for them, so the shift sync keeps a
--    lead who is on the crew. Every other check first locks the event row, so two
--    sessions cannot both pass at once.
-- 2. guard_event_main_lead_change, enforce_event_secondary_lead_row,
--    sync_event_main_and_auto_secondary and upsert_locked_secondary_lead get one
--    small change each. Their other lines are the latest bodies.
-- 3. lead_self_assign_as_responder does the swap in one transaction. It stamps
--    yahpaz.lead_self_assign with the event id, which the main-lead guard and the
--    locked-secondary delete accept.
--
-- Safe to run twice: create or replace and drop trigger if exists.

create or replace function public.is_event_lead(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id and e.shift_lead_id = p_user_id
  ) or exists (
    select 1 from public.event_secondary_leads s
    where s.event_id = p_event_id and s.user_id = p_user_id
  );
$$;

create or replace function public.is_event_responder(p_event_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.event_responders er
    where er.event_id = p_event_id and er.responder_id = p_user_id
  );
$$;

revoke all on function public.is_event_lead(uuid, uuid) from public, anon, authenticated;
revoke all on function public.is_event_responder(uuid, uuid) from public, anon, authenticated;

create or replace function public.is_shift_born_event(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id and e.origin = 'shift'
  );
$$;

-- Same-time writes: the person's two roles are written in different tables, so
-- the event row is the one thing both sessions can wait on.
create or replace function public.lock_event_for_role_check(p_event_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  select 1 from public.events e where e.id = p_event_id for no key update;
$$;

revoke all on function public.is_shift_born_event(uuid) from public, anon, authenticated;
revoke all on function public.lock_event_for_role_check(uuid) from public, anon, authenticated;

create or replace function public.enforce_lead_not_responder()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event_id uuid;
  v_person_id uuid;
  v_breaks_rule boolean;
begin
  if tg_table_name = 'events' then
    if tg_op = 'UPDATE' and old.shift_lead_id is not distinct from new.shift_lead_id then
      return new;
    end if;
    if new.origin is not distinct from 'shift' then
      return new;
    end if;
    v_event_id := new.id;
    v_person_id := new.shift_lead_id;
    v_breaks_rule := public.is_event_responder(v_event_id, v_person_id);
  elsif tg_table_name = 'event_secondary_leads' then
    if tg_op = 'UPDATE'
       and old.user_id is not distinct from new.user_id
       and old.event_id is not distinct from new.event_id then
      return new;
    end if;
    v_event_id := new.event_id;
    if public.is_shift_born_event(v_event_id) then
      return new;
    end if;
    perform public.lock_event_for_role_check(v_event_id);
    v_person_id := new.user_id;
    v_breaks_rule := public.is_event_responder(v_event_id, v_person_id);
  else
    if tg_op = 'UPDATE'
       and old.responder_id is not distinct from new.responder_id
       and old.event_id is not distinct from new.event_id then
      return new;
    end if;
    v_event_id := new.event_id;
    if public.is_shift_born_event(v_event_id) then
      return new;
    end if;
    perform public.lock_event_for_role_check(v_event_id);
    v_person_id := new.responder_id;
    v_breaks_rule := public.is_event_lead(v_event_id, v_person_id);
  end if;

  if v_breaks_rule then
    raise exception 'אחמ״ש באירוע אינו יכול להיות גם כונן באותו אירוע.';
  end if;
  return new;
end;
$$;

drop trigger if exists events_enforce_lead_not_responder on public.events;
create trigger events_enforce_lead_not_responder
before insert or update on public.events
for each row execute function public.enforce_lead_not_responder();

drop trigger if exists event_secondary_leads_enforce_lead_not_responder on public.event_secondary_leads;
create trigger event_secondary_leads_enforce_lead_not_responder
before insert or update on public.event_secondary_leads
for each row execute function public.enforce_lead_not_responder();

drop trigger if exists event_responders_enforce_lead_not_responder on public.event_responders;
create trigger event_responders_enforce_lead_not_responder
before insert or update on public.event_responders
for each row execute function public.enforce_lead_not_responder();

-- Main-lead guard: also accepts the swap function's stamp.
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
  v_self_assign boolean;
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
  v_self_assign :=
    current_setting('yahpaz.lead_self_assign', true) is not distinct from new.id::text;
  if not v_admin and not v_create_transfer and not v_shift_born_fill and not v_self_assign then
    raise exception 'רק מנהל יכול להחליף אחמ״ש ראשי.';
  end if;
  if not public.has_role(new.shift_lead_id, 'shift_lead') then
    raise exception 'אחמ״ש ראשי חייב להיות משתמש עם תפקיד אחמ״ש.';
  end if;
  return new;
end;
$$;

-- Secondary-lead row guard: the caller may delete their own locked row while the
-- swap function runs.
create or replace function public.enforce_event_secondary_lead_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_main uuid;
begin
  if tg_op = 'DELETE' then
    if old.locked
       and current_setting('yahpaz.deleting_event_id', true)
         is distinct from old.event_id::text
       and not (
         current_setting('yahpaz.lead_self_assign', true) is not distinct from old.event_id::text
         and old.user_id is not distinct from auth.uid()
       ) then
      select e.shift_lead_id into v_main from public.events e where e.id = old.event_id;
      -- Promoting a locked secondary to main deletes their secondary row.
      if v_main is distinct from old.user_id then
        raise exception 'לא ניתן להסיר אחמ״ש משני שננעל בעריכה.';
      end if;
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' and old.locked and new.locked = false then
    raise exception 'לא ניתן להסיר אחמ״ש משני שננעל בעריכה.';
  end if;

  select e.shift_lead_id into v_main from public.events e where e.id = new.event_id;
  if v_main is not null and v_main = new.user_id then
    raise exception 'אחמ״ש ראשי אינו יכול להיות גם משני.';
  end if;

  if not public.has_role(new.user_id, 'shift_lead') then
    raise exception 'אחמ״ש משני חייב להיות משתמש עם תפקיד אחמ״ש.';
  end if;

  return new;
end;
$$;

-- The old main becomes a secondary only when they are not a responder (a
-- shift-born event is exempt) and are not the caller of the swap function, who
-- is about to become one.
create or replace function public.sync_event_main_and_auto_secondary()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_field_change boolean;
begin
  if old.shift_lead_id is distinct from new.shift_lead_id then
    delete from public.event_secondary_leads
    where event_id = new.id
      and user_id = new.shift_lead_id;

    if (new.origin is not distinct from 'shift' or not public.is_event_responder(new.id, old.shift_lead_id))
       and current_setting('yahpaz.lead_self_assign', true) is distinct from new.id::text
    then
      insert into public.event_secondary_leads (event_id, user_id, locked)
      values (new.id, old.shift_lead_id, false)
      on conflict (event_id, user_id) do nothing;
    end if;
  end if;

  v_field_change :=
    old.event_date is distinct from new.event_date
    or old.police_event_id is distinct from new.police_event_id
    or old.district_id is distinct from new.district_id
    or old.patrol_callsign is distinct from new.patrol_callsign
    or old.patrol_callsign_prefix is distinct from new.patrol_callsign_prefix
    or old.patrol_callsign_number is distinct from new.patrol_callsign_number
    or old.started_at is distinct from new.started_at
    or old.ended_at is distinct from new.ended_at
    or old.event_type_id is distinct from new.event_type_id
    or old.road_id is distinct from new.road_id
    or old.location is distinct from new.location
    or old.location_place_id is distinct from new.location_place_id
    or old.location_lat is distinct from new.location_lat
    or old.location_lng is distinct from new.location_lng
    or old.location_pin_source is distinct from new.location_pin_source
    or old.notes is distinct from new.notes
    or old.is_cancelled is distinct from new.is_cancelled
    or old.bus_lane is distinct from new.bus_lane
    or old.status is distinct from new.status;
  if not v_field_change
     and old.shift_lead_id is not distinct from new.shift_lead_id
     and old.updated_at is distinct from new.updated_at then
    v_field_change := true;
  end if;

  if v_field_change
     and auth.uid() is not null
     and coalesce(current_setting('yahpaz.skip_auto_secondary', true), '') is distinct from '1'
  then
    perform public.upsert_locked_secondary_lead(new.id, auth.uid());
  end if;

  return new;
end;
$$;

-- A responder is never locked in as a secondary, so a responder's field or
-- map-pin write still saves. A shift-born event is exempt, so its lead who is on
-- the crew is still locked in.
create or replace function public.upsert_locked_secondary_lead(p_event_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_main uuid;
begin
  if p_event_id is null or p_user_id is null then
    return;
  end if;
  if public.is_app_review_demo_caller() then
    return;
  end if;
  if not public.has_role(p_user_id, 'shift_lead') then
    return;
  end if;
  if public.is_event_responder(p_event_id, p_user_id)
     and not public.is_shift_born_event(p_event_id)
  then
    return;
  end if;
  select e.shift_lead_id into v_main from public.events e where e.id = p_event_id;
  if v_main is null or v_main = p_user_id then
    return;
  end if;
  insert into public.event_secondary_leads (event_id, user_id, locked)
  values (p_event_id, p_user_id, true)
  on conflict (event_id, user_id) do update
    set locked = true;
end;
$$;

revoke all on function public.upsert_locked_secondary_lead(uuid, uuid) from public, anon, authenticated;

-- Checks the caller and the chosen new main. Raises the Hebrew reason when the
-- swap is not allowed. Returns true when the caller is the main lead.
create or replace function public.check_lead_self_assign(
  p_event public.events,
  p_caller_id uuid,
  p_new_main_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_is_main boolean := p_event.shift_lead_id = p_caller_id;
begin
  if not public.is_event_lead(p_event.id, p_caller_id)
     or not exists (select 1 from public.profiles p where p.id = p_caller_id and p.active)
  then
    raise exception 'רק אחמ״ש של האירוע יכול להשתבץ בו ככונן.';
  end if;
  if p_event.origin = 'shift' then
    raise exception 'אי אפשר להשתבץ ככונן באירוע שנוצר ממשמרת.';
  end if;
  if p_event.is_cancelled then
    raise exception 'אי אפשר להשתבץ ככונן באירוע שבוטל.';
  end if;
  if not public.is_event_id_edit_unlocked(p_event.id) then
    raise exception 'האירוע נעול לעריכה.';
  end if;
  if public.is_event_responder(p_event.id, p_caller_id) then
    raise exception 'אתם כבר משובצים באירוע ככונן.';
  end if;

  if not v_caller_is_main then
    if p_new_main_id is not null then
      raise exception 'אחמ״ש משני אינו בוחר אחמ״ש ראשי.';
    end if;
    return false;
  end if;

  if p_new_main_id is null or p_new_main_id = p_caller_id then
    raise exception 'יש לבחור אחמ״ש ראשי אחר לאירוע.';
  end if;
  if not exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    where p.id = p_new_main_id
      and p.active
      and ur.role = 'shift_lead'::public.app_role
      and p.is_app_review_demo = public.is_app_review_demo_caller()
  ) then
    raise exception 'האחמ״ש שנבחר אינו פעיל או אינו בעל תפקיד אחמ״ש.';
  end if;
  if public.is_event_responder(p_event.id, p_new_main_id) then
    raise exception 'האחמ״ש שנבחר משובץ באירוע ככונן.';
  end if;
  return true;
end;
$$;

revoke all on function public.check_lead_self_assign(public.events, uuid, uuid)
  from public, anon, authenticated;

-- Returns the main lead after the swap.
create or replace function public.lead_self_assign_as_responder(
  p_event_id uuid,
  p_new_main_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_id uuid := auth.uid();
  v_event public.events;
  v_caller_is_main boolean;
begin
  if v_caller_id is null then
    raise exception 'יש להתחבר כדי להשתבץ באירוע.';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'רק אחמ״ש של האירוע יכול להשתבץ בו ככונן.';
  end if;

  v_caller_is_main := public.check_lead_self_assign(v_event, v_caller_id, p_new_main_id);

  perform set_config('yahpaz.lead_self_assign', p_event_id::text, true);

  if v_caller_is_main then
    update public.events set shift_lead_id = p_new_main_id where id = p_event_id;
  end if;

  delete from public.event_secondary_leads
  where event_id = p_event_id and user_id = v_caller_id;

  insert into public.event_responders (event_id, responder_id, started_at, ended_at, status)
  values (p_event_id, v_caller_id, v_event.started_at, v_event.ended_at, 'pending');

  perform public.apply_event_status_from_participations(p_event_id);

  perform set_config('yahpaz.lead_self_assign', '', true);

  return coalesce(p_new_main_id, v_event.shift_lead_id);
end;
$$;

revoke all on function public.lead_self_assign_as_responder(uuid, uuid) from public, anon;
grant execute on function public.lead_self_assign_as_responder(uuid, uuid) to authenticated;

-- Promotes a responder to main lead in one transaction: the responder row goes
-- and the new main is set together, so a refused promotion deletes nothing. The
-- main-lead guard still decides who may change the main lead, and it raises
-- (rolling the delete back) for anyone else. The new main must differ from the
-- current one, so the guard always runs.
create or replace function public.promote_responder_to_main_lead(
  p_event_id uuid,
  p_new_main_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events;
begin
  if auth.uid() is null then
    raise exception 'יש להתחבר כדי להחליף אחמ״ש ראשי.';
  end if;

  select * into v_event from public.events where id = p_event_id for update;
  if not found then
    raise exception 'האירוע לא נמצא.';
  end if;
  if p_new_main_id is null or p_new_main_id = v_event.shift_lead_id then
    raise exception 'יש לבחור אחמ״ש ראשי אחר לאירוע.';
  end if;
  if not public.is_event_id_edit_unlocked(p_event_id) then
    raise exception 'האירוע נעול לעריכה.';
  end if;

  delete from public.event_responders
  where event_id = p_event_id and responder_id = p_new_main_id;

  update public.events set shift_lead_id = p_new_main_id where id = p_event_id;
end;
$$;

revoke all on function public.promote_responder_to_main_lead(uuid, uuid) from public, anon;
grant execute on function public.promote_responder_to_main_lead(uuid, uuid) to authenticated;
