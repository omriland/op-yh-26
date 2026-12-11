-- מנהל משמרות: the shift powers that only the super admin (and, for some, a מנהל) had.
--
-- has_shift_manager_powers() is true for shift_manager, admin and super_admin. A person
-- with the role also holds shift_lead and responder rows, so every אחמ״ש rule keeps
-- applying. The six functions below are recreated from their latest bodies with ONLY the
-- role gate changed (and the private-car message):
--   set_shift_born_event_type          was super_admin only
--   enforce_personal_car_odometer_admin was admin or super_admin
--   keep_shift_created_by              was admin or super_admin (legacy shifts only)
--   delete_empty_shift_event           the other-lead refusal skips admin / super_admin
--   sync_shift_born_events             the same skip when a legacy tally is lowered
--   delete_event                       new branch: shift manager, events opened from a shift only
--
-- Requires 20261211090000_shift_manager_role_enum.sql to be committed first: a new enum
-- value cannot be used in the transaction that adds it. The deploy workflow runs the two
-- files as two steps.
--
-- A later file that recreates any of these six functions must run after this step in the
-- deploy workflow (it is the last migration step), or it must call has_shift_manager_powers()
-- itself; otherwise the power is removed. The deploy replays older files that recreate
-- set_shift_born_event_type, delete_empty_shift_event and sync_shift_born_events on every
-- run, which is why this file is applied last. src/lib/shiftManagerMigration.test.ts keeps
-- each body equal to its source.
--
-- Idempotent: create or replace.

begin;
set local lock_timeout = '5s';

do $$
begin
  if not exists (
    select 1
    from pg_enum e
    join pg_type t on t.oid = e.enumtypid
    where t.typnamespace = 'public'::regnamespace
      and t.typname = 'app_role'
      and e.enumlabel = 'shift_manager'
  ) then
    raise exception 'app_role has no shift_manager value: apply 20261211090000_shift_manager_role_enum.sql first.';
  end if;
end;
$$;

create or replace function public.has_shift_manager_powers()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role(auth.uid(), 'shift_manager')
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin');
$$;

revoke all on function public.has_shift_manager_powers() from public, anon;
grant execute on function public.has_shift_manager_powers() to authenticated, service_role;

create or replace function public.set_shift_born_event_type(
  p_event_id uuid,
  p_event_type_id uuid,
  p_expected_updated_at timestamptz
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_updated int;
begin
  if auth.uid() is null or not public.has_shift_manager_powers() then
    raise exception 'אין הרשאה';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found or v_event.origin is distinct from 'shift' or v_event.shift_id is null then
    raise exception 'אין הרשאה';
  end if;

  if p_event_type_id is null or not exists (
    select 1 from public.event_types et where et.id = p_event_type_id
  ) then
    raise exception 'יש לבחור סוג אירוע.';
  end if;

  if v_event.event_type_id is not distinct from p_event_type_id then
    return v_event.updated_at;
  end if;

  if v_event.updated_at is distinct from p_expected_updated_at then
    raise exception 'מישהו שמר לפניך — רעננו';
  end if;

  perform set_config('yahpaz.skip_auto_secondary', '1', true);

  update public.events
  set
    event_type_id = p_event_type_id,
    last_saved_by = auth.uid(),
    updated_at = now()
  where id = p_event_id
    and origin = 'shift'
    and updated_at = p_expected_updated_at;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'מישהו שמר לפניך — רעננו';
  end if;

  update public.shift_event_type_counts
  set count = greatest(count - 1, 0)
  where shift_id = v_event.shift_id
    and event_type_id = v_event.event_type_id;

  insert into public.shift_event_type_counts (shift_id, event_type_id, count)
  values (v_event.shift_id, p_event_type_id, 1)
  on conflict (shift_id, event_type_id)
  do update set count = public.shift_event_type_counts.count + 1;

  return (select updated_at from public.events where id = p_event_id);
end;
$$;

revoke all on function public.set_shift_born_event_type(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.set_shift_born_event_type(uuid, uuid, timestamptz) to authenticated;

create or replace function public.enforce_personal_car_odometer_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('yahpaz.deleting_account', true) = '1' then
    return new;
  end if;
  if public.has_shift_manager_powers() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.vehicle_type = 'personal'
       and (new.odometer_start is not null
            or new.odometer_end is not null
            or new.total_km is not null) then
      raise exception 'ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.';
    end if;
    return new;
  end if;

  if (old.vehicle_type = 'personal' or new.vehicle_type = 'personal')
     and (new.odometer_start is distinct from old.odometer_start
          or new.odometer_end is distinct from old.odometer_end
          or new.total_km is distinct from old.total_km) then
    raise exception 'ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.';
  end if;

  -- Switching a shift that already carries kilometres to a private car would
  -- turn them into a refund nobody who is allowed to enter them approved.
  if new.vehicle_type = 'personal'
     and old.vehicle_type is distinct from 'personal'
     and (new.odometer_start is not null
          or new.odometer_end is not null
          or new.total_km is not null) then
    raise exception 'ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.';
  end if;

  -- The refund goes to the owner of the plate: moving it after the kilometres
  -- are set moves the refund to someone else.
  if new.vehicle_type = 'personal'
     and new.personal_vehicle_id is distinct from old.personal_vehicle_id
     and (new.odometer_start is not null
          or new.odometer_end is not null
          or new.total_km is not null) then
    raise exception 'ברכב פרטי רק מנהל או מנהל משמרות מעדכנים את מד האוץ.';
  end if;
  return new;
end;
$$;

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
     and not public.has_shift_manager_powers() then
    new.shift_lead_id := old.shift_lead_id;
  end if;
  return new;
end;
$$;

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
     and not public.has_shift_manager_powers()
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

create or replace function public.sync_shift_born_events(p_shift_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shift public.shifts%rowtype;
  v_is_lead boolean;
  v_type record;
  v_existing uuid[];
  v_empty uuid[];
  v_desired int;
  v_have int;
  v_need int;
  v_drop int;
  v_new_id uuid;
  i int;
begin
  select * into v_shift from public.shifts where id = p_shift_id;
  if not found then
    raise exception 'אין הרשאה';
  end if;

  v_is_lead := public.is_shift_unrestricted_user();

  if not v_is_lead then
    if not public.is_assigned_to_shift(p_shift_id) then
      raise exception 'אין הרשאה';
    end if;
    if v_shift.starts_at is null
       and v_shift.shift_date > (timezone('Asia/Jerusalem', now()))::date then
      raise exception 'ניתן לעדכן את המשמרת החל מתאריך המשמרת.';
    end if;
  end if;

  if v_shift.starts_at is null then
    for v_type in
      select et.id as event_type_id, coalesce(c.count, 0) as desired
      from public.event_types et
      left join public.shift_event_type_counts c
        on c.event_type_id = et.id and c.shift_id = p_shift_id
    loop
      v_desired := v_type.desired;

      select coalesce(array_agg(e.id order by e.created_at), '{}')
      into v_existing
      from public.events e
      where e.origin = 'shift'
        and e.shift_id = p_shift_id
        and e.event_type_id = v_type.event_type_id;

      v_have := coalesce(cardinality(v_existing), 0);

      if v_desired > v_have then
        v_need := v_desired - v_have;
        for i in 1..v_need loop
          insert into public.events (
            shift_lead_id,
            event_date,
            event_type_id,
            status,
            origin,
            shift_id
          )
          values (
            v_shift.shift_lead_id,
            v_shift.shift_date,
            v_type.event_type_id,
            'in_progress',
            'shift',
            p_shift_id
          )
          returning id into v_new_id;
        end loop;
      elsif v_desired < v_have then
        select coalesce(array_agg(e.id order by e.created_at desc), '{}')
        into v_empty
        from public.events e
        where e.id = any (v_existing)
          and public.shift_born_event_is_empty(e.id);

        v_drop := v_have - v_desired;
        if coalesce(cardinality(v_empty), 0) < v_drop then
          raise exception 'לא ניתן להקטין — קיימים אירועים שמולאו';
        end if;

        if public.has_role(auth.uid(), 'shift_lead')
           and not public.has_shift_manager_powers()
     and v_shift.shift_lead_id is distinct from auth.uid() then
          raise exception 'אין הרשאה למחוק אירוע שנוצר על ידי אחמ״ש אחר.';
        end if;

        delete from public.events
        where id in (select unnest(v_empty[1:v_drop]));
      end if;
    end loop;
  end if;

  for v_new_id in
    select e.id
    from public.events e
    where e.origin = 'shift' and e.shift_id = p_shift_id
  loop
    insert into public.event_responders (event_id, responder_id, status)
    select
      v_new_id,
      sr.responder_id,
      case
        when (select ev.status from public.events ev where ev.id = v_new_id) = 'done'
          then 'done'::public.participation_status
        else 'pending'::public.participation_status
      end
    from public.shift_responders sr
    where sr.shift_id = p_shift_id
    on conflict (event_id, responder_id) do nothing;

    delete from public.event_responders er
    where er.event_id = v_new_id
      and not exists (
        select 1
        from public.shift_responders sr
        where sr.shift_id = p_shift_id and sr.responder_id = er.responder_id
      );
  end loop;
end;
$$;

create or replace function public.delete_event(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lead uuid;
  v_origin public.event_origin;
  v_shift_id uuid;
  v_type_id uuid;
  v_allowed boolean := false;
begin
  if auth.uid() is null then
    raise exception 'אין הרשאה';
  end if;

  select e.shift_lead_id, e.origin, e.shift_id, e.event_type_id
    into v_lead, v_origin, v_shift_id, v_type_id
  from public.events e
  where e.id = p_event_id;

  if not found then
    raise exception 'האירוע אינו קיים.';
  end if;

  if public.has_role(auth.uid(), 'super_admin')
     or public.has_role(auth.uid(), 'admin') then
    v_allowed := true;
  elsif public.has_shift_manager_powers() and v_origin = 'shift' then
    v_allowed := true;
  elsif public.has_role(auth.uid(), 'shift_lead')
     and v_lead is not distinct from auth.uid() then
    v_allowed := true;
  end if;

  if not v_allowed then
    if v_lead is distinct from auth.uid() then
      raise exception 'אין הרשאה למחוק אירוע שנוצר על ידי אחמ״ש אחר.';
    end if;
    raise exception 'מחיקת האירוע נכשלה. בדקו את החיבור ונסו שוב.';
  end if;

  if v_origin = 'shift' and v_shift_id is not null and v_type_id is not null then
    update public.shift_event_type_counts
    set count = greatest(count - 1, 0)
    where shift_id = v_shift_id
      and event_type_id = v_type_id;
  end if;

  delete from public.events where id = p_event_id;
end;
$$;

commit;
