-- Rollback checks for the volunteer-system sync (migrations 20261216090000 and 20261216090100).
-- Run once against production only with the owner's yes. Everything rolls back at the end.
-- Each check raises an exception when the behaviour is wrong, and prints a notice when it is right (check N ok).

begin;

create or replace function pg_temp.act_as(user_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function pg_temp.act_as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('role', 'service_role', true);
end $$;

create or replace function pg_temp.act_as_postgres() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('role', 'postgres', true);
end $$;

do $$
declare
  admin_id uuid;
  linked_id uuid;
  unlinked_id uuid;
  absence_row_id text := 'test-absence-1';
  failed boolean;
  lock_message text;
  link_message text;
  changed_rows integer;
  stored_status text;
begin
  select user_id into admin_id from public.user_roles where role = 'admin' limit 1;
  select id into linked_id from public.profiles
    where deleted_at is null and id <> admin_id and volunteer_system_callsign is null
      and is_app_review_demo is not true
      and id not in (select user_id from public.user_roles where role in ('admin', 'super_admin', 'shift_lead'))
    order by id limit 1;
  select id into unlinked_id from public.profiles
    where deleted_at is null and id not in (admin_id, linked_id) and volunteer_system_callsign is null
      and is_app_review_demo is not true
      and id not in (select user_id from public.user_roles where role in ('admin', 'super_admin', 'shift_lead'))
    order by id limit 1;
  if admin_id is null or linked_id is null or unlinked_id is null then
    raise exception 'setup: need an admin and two ordinary profiles';
  end if;

  -- Link one test profile (as postgres, like the sync does).
  update public.profiles set volunteer_system_callsign = 'test-callsign-1' where id = linked_id;
  insert into public.volunteer_absences (id, callsign, starts_on, ends_on, synced_at)
    values (absence_row_id, 'test-callsign-1', current_date - 1, current_date + 3, now());

  -- 1. Admin changing status on a linked profile raises the lock error (P0001, Hebrew text).
  perform pg_temp.act_as(admin_id);
  failed := false;
  begin
    update public.profiles set volunteer_status = 'phone_training' where id = linked_id;
  exception when raise_exception then
    get stacked diagnostics lock_message = message_text;
    failed := lock_message ~ '[א-ת]';
  end;
  if not failed then raise exception 'check 1 failed: admin changed a linked status, or the error was not the lock'; end if;
  raise notice 'check 1 ok: lock error "%"', lock_message;

  -- 2. Admin changing status on an unlinked profile succeeds and the new value is stored.
  update public.profiles set volunteer_status = 'phone_training' where id = unlinked_id;
  get diagnostics changed_rows = row_count;
  select volunteer_status::text into stored_status from public.profiles where id = unlinked_id;
  if changed_rows <> 1 or stored_status is distinct from 'phone_training' then
    raise exception 'check 2 failed: unlinked status not updated (rows %, status %)', changed_rows, stored_status;
  end if;
  raise notice 'check 2 ok';

  -- 3. Service role changing a linked status succeeds and the new value is stored.
  perform pg_temp.act_as_service();
  update public.profiles set volunteer_status = 'basic_training' where id = linked_id;
  get diagnostics changed_rows = row_count;
  select volunteer_status::text into stored_status from public.profiles where id = linked_id;
  if changed_rows <> 1 or stored_status is distinct from 'basic_training' then
    raise exception 'check 3 failed: sync could not change a linked status (rows %, status %)', changed_rows, stored_status;
  end if;
  raise notice 'check 3 ok';

  -- 4. A user clearing their own link raises the link-guard error, not the status lock.
  perform pg_temp.act_as(linked_id);
  failed := false;
  begin
    update public.profiles set volunteer_system_callsign = null where id = linked_id;
  exception when raise_exception then
    get stacked diagnostics link_message = message_text;
    failed := link_message ~ '[א-ת]' and link_message is distinct from lock_message;
  end;
  if not failed then raise exception 'check 4 failed: user cleared own link, or the error was not the link guard'; end if;
  raise notice 'check 4 ok: link guard error "%"', link_message;

  -- 5. A user setting themselves available while an absence covers today records an override.
  perform pg_temp.act_as_postgres();
  update public.profiles set availability = 'unavailable', available_from = current_date + 4,
    availability_override_at = null, availability_override_absence_ids = null where id = linked_id;
  perform pg_temp.act_as(linked_id);
  update public.profiles set availability = 'available', available_from = null where id = linked_id;
  if not exists (
    select 1 from public.profiles
    where id = linked_id and availability_override_at is not null
      and availability_override_absence_ids = array[absence_row_id]
  ) then raise exception 'check 5 failed: override not captured'; end if;
  raise notice 'check 5 ok';

  -- 6. A service-role availability write leaves the override empty.
  perform pg_temp.act_as_postgres();
  update public.profiles set availability_override_at = null, availability_override_absence_ids = null where id = linked_id;
  perform pg_temp.act_as_service();
  update public.profiles set availability = 'unavailable', available_from = current_date + 4 where id = linked_id;
  if exists (select 1 from public.profiles where id = linked_id and availability_override_at is not null) then
    raise exception 'check 6 failed: sync write counted as manual';
  end if;
  raise notice 'check 6 ok';

  -- 7. A client sending availability_override_at alone does not change it.
  perform pg_temp.act_as(linked_id);
  update public.profiles set availability_override_at = now() where id = linked_id;
  if exists (select 1 from public.profiles where id = linked_id and availability_override_at is not null) then
    raise exception 'check 7 failed: client set the override';
  end if;
  raise notice 'check 7 ok';

  -- 8. A user cannot read another person's absences; an admin can.
  perform pg_temp.act_as(unlinked_id);
  if exists (select 1 from public.volunteer_absences where id = absence_row_id) then
    raise exception 'check 8 failed: user read another person''s absence';
  end if;
  perform pg_temp.act_as(admin_id);
  if not exists (select 1 from public.volunteer_absences where id = absence_row_id) then
    raise exception 'check 8 failed: admin cannot read absences';
  end if;
  raise notice 'check 8 ok';

  -- 9. volunteer_sync_apply cannot be called as authenticated.
  perform pg_temp.act_as(admin_id);
  failed := false;
  begin
    perform public.volunteer_sync_apply(gen_random_uuid(), '{}'::jsonb);
  exception when insufficient_privilege then failed := true;
  end;
  if not failed then raise exception 'check 9 failed: authenticated can run apply'; end if;
  raise notice 'check 9 ok';

  -- 10 and 11 run as the service role.
  perform pg_temp.act_as_service();
  declare
    begin_result jsonb;
    second_begin_result jsonb;
    run_id uuid;
    plan jsonb;
    before_availability text;
    before_available_from date;
    before_override_at timestamptz;
    control_id uuid := unlinked_id;
  begin
    update public.volunteer_sync_state set mode = 'live', lock_until = null;

    -- 11. begin returns null while the lock is held.
    -- begin returns jsonb with run_id, mode and the last good counts, or null when the lock is held.
    begin_result := public.volunteer_sync_begin();
    second_begin_result := public.volunteer_sync_begin();
    if begin_result is null then raise exception 'check 11 failed: first begin returned null'; end if;
    if second_begin_result is not null then raise exception 'check 11 failed: overlapping run allowed'; end if;
    if not (begin_result ? 'mode') then raise exception 'check 11 failed: begin result has no mode'; end if;
    run_id := (begin_result->>'run_id')::uuid;
    if run_id is null then raise exception 'check 11 failed: begin result has no run_id'; end if;
    raise notice 'check 11 ok';

    -- 10. Read the plan's values while the row is available with no override, then change it the real way
    -- (as the user): unavailable, then available again. availability and available_from match the plan
    -- again, so only availability_override_at differs.
    perform pg_temp.act_as_postgres();
    update public.profiles set availability = 'available', available_from = null,
      availability_override_at = null, availability_override_absence_ids = null where id = linked_id;
    update public.profiles set volunteer_system_callsign = 'test-callsign-2',
      availability = 'available', available_from = null,
      availability_override_at = null, availability_override_absence_ids = null where id = control_id;
    select availability::text, available_from, availability_override_at
      into before_availability, before_available_from, before_override_at
      from public.profiles where id = linked_id;

    perform pg_temp.act_as(linked_id);
    update public.profiles set availability = 'unavailable', available_from = current_date + 4 where id = linked_id;
    update public.profiles set availability = 'available', available_from = null where id = linked_id;
    if not exists (select 1 from public.profiles where id = linked_id and availability_override_at is not null) then
      raise exception 'check 10 setup failed: the user change did not record an override';
    end if;

    perform pg_temp.act_as_service();
    plan := jsonb_build_object(
      'links', '[]'::jsonb, 'statuses', '[]'::jsonb, 'absences', '[]'::jsonb,
      'availability', jsonb_build_array(
        jsonb_build_object(
          'profile_id', linked_id, 'availability', 'unavailable', 'available_from', (current_date + 4)::text,
          'expected_availability', before_availability, 'expected_available_from', before_available_from::text,
          'expected_override_at', before_override_at),
        jsonb_build_object(
          'profile_id', control_id, 'availability', 'unavailable', 'available_from', (current_date + 4)::text,
          'expected_availability', 'available', 'expected_available_from', null,
          'expected_override_at', null)));
    perform public.volunteer_sync_apply(run_id, plan);

    if not exists (select 1 from public.profiles where id = control_id and availability = 'unavailable') then
      raise exception 'check 10 failed: apply did not write a row that matched the plan';
    end if;
    if not exists (select 1 from public.profiles where id = linked_id and availability = 'available') then
      raise exception 'check 10 failed: apply overwrote a row changed after the plan was read';
    end if;
    raise notice 'check 10 ok';
  end;
end $$;

rollback;
