-- Volunteer-system sync: link columns, stored absences, sync state and run log,
-- the status lock, override capture on availability, and the three sync RPCs.
-- The new status values live in 20261216090000, which must be applied first.

-- ---------------------------------------------------------------------------
-- Profile columns
-- ---------------------------------------------------------------------------

alter table public.profiles
  add column if not exists volunteer_system_callsign text unique,
  add column if not exists volunteer_system_synced_at timestamptz,
  add column if not exists availability_override_at timestamptz,
  add column if not exists availability_override_absence_ids text[];

comment on column public.profiles.volunteer_system_callsign is
  'Callsign of this person in the volunteer system. Set only by the sync. While set, volunteer_status is locked.';
comment on column public.profiles.volunteer_system_synced_at is
  'When the sync last linked this profile.';
comment on column public.profiles.availability_override_at is
  'Set when a signed-in person changed availability by hand. The sync respects it while it holds.';
comment on column public.profiles.availability_override_absence_ids is
  'Ids of the volunteer-system absences that covered today when the manual change was made.';

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.volunteer_absences (
  id text primary key,
  callsign text not null,
  starts_on date not null,
  ends_on date not null,
  synced_at timestamptz not null default now()
);

create index if not exists volunteer_absences_callsign_idx
  on public.volunteer_absences (callsign);

create table if not exists public.volunteer_sync_state (
  id boolean primary key default true check (id),
  mode text not null default 'report' check (mode in ('report', 'live')),
  lock_until timestamptz,
  lock_run_id uuid,
  last_good_at timestamptz,
  last_good_volunteer_count integer,
  last_good_absence_count integer,
  consecutive_failures integer not null default 0,
  consecutive_count_drop_failures integer not null default 0,
  alert_open boolean not null default false,
  alerted_unknown_statuses text[] not null default '{}'
);

-- The deploy replays this file on a database that already has the table, where
-- create table if not exists skips the column added after the first deploy.
alter table public.volunteer_sync_state
  add column if not exists consecutive_count_drop_failures integer not null default 0;

create table if not exists public.volunteer_sync_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  mode text,
  outcome text,
  counts jsonb,
  changes jsonb,
  error text
);

insert into public.volunteer_sync_state (id)
values (true)
on conflict (id) do nothing;

alter table public.volunteer_absences enable row level security;
alter table public.volunteer_sync_state enable row level security;
alter table public.volunteer_sync_runs enable row level security;

revoke all on public.volunteer_sync_state from anon, authenticated;
revoke all on public.volunteer_sync_runs from anon, authenticated;
revoke all on public.volunteer_absences from anon, authenticated;
grant select on public.volunteer_absences to authenticated;

drop policy if exists volunteer_absences_select on public.volunteer_absences;
create policy volunteer_absences_select on public.volunteer_absences
  for select to authenticated
  using (
    (select public.has_role(auth.uid(), 'admin'))
    or (select public.has_role(auth.uid(), 'super_admin'))
    or (select public.has_role(auth.uid(), 'shift_lead'))
    or callsign = (
      select p.volunteer_system_callsign from public.profiles p where p.id = auth.uid()
    )
  );

-- Pre-launch gate, the same policy 20261029180000 adds to every RLS table.
do $$
declare
  t text;
begin
  foreach t in array array['volunteer_absences']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_prelaunch_gate', t);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated '
      || 'using (not (select public.is_prelaunch_blocked_caller())) '
      || 'with check (not (select public.is_prelaunch_blocked_caller()))',
      t || '_prelaunch_gate', t
    );
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Status lock: a linked profile's status comes from the volunteer system
-- ---------------------------------------------------------------------------

create or replace function public.guard_volunteer_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.volunteer_status is distinct from old.volunteer_status then
    -- Signed-in callers (admins included) cannot change a linked status.
    if auth.uid() is not null and old.volunteer_system_callsign is not null then
      raise exception 'הסטטוס מתעדכן ממערכת המתנדבים ולא ניתן לשנות אותו כאן.';
    end if;

    -- Service role / no JWT (sync, invite, migrations) and admins may change it.
    if auth.uid() is not null and not public.has_role(auth.uid(), 'admin') then
      raise exception 'סטטוס משתמש ניתן לשינוי רק על ידי מנהל';
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Link guard: only the service role writes the link columns
-- ---------------------------------------------------------------------------

create or replace function public.guard_volunteer_system_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and (new.volunteer_system_callsign is distinct from old.volunteer_system_callsign
          or new.volunteer_system_synced_at is distinct from old.volunteer_system_synced_at) then
    raise exception 'הקישור למערכת המתנדבים מתעדכן אוטומטית ולא ניתן לשנות אותו.';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_guard_volunteer_system_link on public.profiles;
create trigger profiles_guard_volunteer_system_link
  before update on public.profiles
  for each row
  execute function public.guard_volunteer_system_link();

-- ---------------------------------------------------------------------------
-- Override capture: a signed-in availability change is a manual override
-- ---------------------------------------------------------------------------

create or replace function public.guard_profile_availability()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (timezone('Asia/Jerusalem', now()))::date;
begin
  if new.availability is not distinct from old.availability
     and new.available_from is not distinct from old.available_from then
    -- A client cannot set the override columns without changing availability.
    if auth.uid() is not null then
      new.availability_override_at := old.availability_override_at;
      new.availability_override_absence_ids := old.availability_override_absence_ids;
    end if;
    return new;
  end if;

  if new.availability = 'available' then
    new.available_from := null;
  elsif new.available_from is not null and new.available_from <= today then
    raise exception 'בחרו תאריך מהמחר או השאירו ריק.';
  end if;

  if auth.uid() is null then
    return new;
  end if;

  if not (public.has_role(auth.uid(), 'admin') or auth.uid() = new.id) then
    raise exception 'אין הרשאה לעדכון זמינות.';
  end if;

  new.availability_override_at := now();
  new.availability_override_absence_ids := array(
    select a.id
    from public.volunteer_absences a
    where a.callsign = old.volunteer_system_callsign
      and a.starts_on <= today
      and a.ends_on >= today
    order by a.id
  );
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sync RPCs (service role only)
-- ---------------------------------------------------------------------------

-- Takes the run lock and opens a run. Returns null while another run holds the lock.
-- Runs still marked 'running' once the lock is free never finished: they count as failures.
create or replace function public.volunteer_sync_begin()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  state_row public.volunteer_sync_state%rowtype;
  new_run_id uuid := gen_random_uuid();
  timed_out_runs integer;
begin
  select * into state_row from public.volunteer_sync_state where id for update;

  if state_row.lock_until > now() then
    return null;
  end if;

  update public.volunteer_sync_runs
  set finished_at = now(), outcome = 'failed', error = 'timed out'
  where outcome = 'running';
  get diagnostics timed_out_runs = row_count;

  update public.volunteer_sync_state
  set lock_until = now() + interval '3 minutes',
      lock_run_id = new_run_id,
      consecutive_failures = consecutive_failures + timed_out_runs
  where id
  returning * into state_row;

  delete from public.volunteer_sync_runs where started_at < now() - interval '30 days';

  insert into public.volunteer_sync_runs (id, mode, outcome)
  values (new_run_id, state_row.mode, 'running');

  return jsonb_build_object(
    'run_id', new_run_id,
    'mode', state_row.mode,
    'last_good_at', state_row.last_good_at,
    'last_good_volunteer_count', state_row.last_good_volunteer_count,
    'last_good_absence_count', state_row.last_good_absence_count,
    'consecutive_failures', state_row.consecutive_failures,
    'consecutive_count_drop_failures', state_row.consecutive_count_drop_failures
  );
end;
$$;

-- Applies the plan in live mode, and in both modes logs the run and updates the state.
-- Plan keys: links, statuses, availability, absences (required, may be empty), and optionally
-- counts {volunteers, absences}. The mode is the one recorded when the run began.
-- Timestamps in expected_override_at must be passed back exactly as they were read.
create or replace function public.volunteer_sync_apply(p_run_id uuid, p_plan jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  state_row public.volunteer_sync_state%rowtype;
  sync_mode text;
  israel_today date := (timezone('Asia/Jerusalem', now()))::date;
  planned_availability integer := jsonb_array_length(coalesce(p_plan->'availability', '[]'::jsonb));
  applied_links integer := 0;
  applied_statuses integer := 0;
  applied_availability integer := 0;
  stored_absences integer := 0;
  volunteer_count integer;
  absence_count integer;
  run_counts jsonb;
begin
  select * into state_row from public.volunteer_sync_state where id for update;

  if state_row.lock_run_id is distinct from p_run_id or state_row.lock_until is null or state_row.lock_until <= now() then
    raise exception 'volunteer sync run % does not hold the lock', p_run_id;
  end if;

  select mode into sync_mode
  from public.volunteer_sync_runs
  where id = p_run_id and outcome = 'running';

  if sync_mode is null then
    raise exception 'volunteer sync run % is not running', p_run_id;
  end if;

  if jsonb_typeof(p_plan->'absences') is distinct from 'array' then
    raise exception 'volunteer sync plan has no absences list';
  end if;

  -- Stored in both modes, so override capture always sees current absences.
  delete from public.volunteer_absences where true;
  insert into public.volunteer_absences (id, callsign, starts_on, ends_on, synced_at)
  select distinct on (e.id) e.id, e.callsign, e.starts_on, e.ends_on, now()
  from jsonb_to_recordset(p_plan->'absences')
    as e(id text, callsign text, starts_on date, ends_on date)
  order by e.id;
  get diagnostics stored_absences = row_count;

  if sync_mode = 'live' then
    -- A deleted account must not keep a callsign another profile may need.
    update public.profiles
    set volunteer_system_callsign = null,
        volunteer_system_synced_at = null
    where deleted_at is not null
      and volunteer_system_callsign is not null;

    -- A callsign planned for two profiles is ambiguous: link neither.
    with planned as (
      select e.profile_id, e.callsign
      from jsonb_to_recordset(coalesce(p_plan->'links', '[]'::jsonb))
        as e(profile_id uuid, callsign text)
    ),
    unambiguous as (
      select profile_id, callsign
      from planned
      where callsign in (select callsign from planned group by callsign having count(*) = 1)
    )
    update public.profiles as p
    set volunteer_system_callsign = e.callsign,
        volunteer_system_synced_at = now()
    from unambiguous e
    where p.id = e.profile_id
      and p.deleted_at is null
      and p.volunteer_system_callsign is distinct from e.callsign
      and not exists (
        select 1 from public.profiles other
        where other.volunteer_system_callsign = e.callsign and other.id <> e.profile_id
      );
    get diagnostics applied_links = row_count;

    -- A status counts only for the callsign it was read from.
    update public.profiles as p
    set volunteer_status = e.volunteer_status
    from jsonb_to_recordset(coalesce(p_plan->'statuses', '[]'::jsonb))
      as e(profile_id uuid, callsign text, volunteer_status public.volunteer_status)
    where p.id = e.profile_id
      and p.volunteer_system_callsign = e.callsign
      and p.volunteer_status is distinct from e.volunteer_status;
    get diagnostics applied_statuses = row_count;

    -- A date that is not after today would make guard_profile_availability abort the run.
    update public.profiles as p
    set availability = e.availability,
        available_from = e.available_from,
        availability_override_at = case when e.clear_override then null else p.availability_override_at end,
        availability_override_absence_ids = case when e.clear_override then null else p.availability_override_absence_ids end
    from jsonb_to_recordset(coalesce(p_plan->'availability', '[]'::jsonb))
      as e(profile_id uuid, availability public.availability_status, available_from date,
           expected_availability public.availability_status, expected_available_from date,
           expected_override_at timestamptz, clear_override boolean)
    where p.id = e.profile_id
      and (e.availability = 'available' or e.available_from is null or e.available_from > israel_today)
      and p.availability is not distinct from e.expected_availability
      and p.available_from is not distinct from e.expected_available_from
      and p.availability_override_at is not distinct from e.expected_override_at;
    get diagnostics applied_availability = row_count;
  end if;

  volunteer_count := coalesce((p_plan->'counts'->>'volunteers')::integer, 0);
  absence_count := coalesce((p_plan->'counts'->>'absences')::integer, stored_absences);
  run_counts := jsonb_build_object(
    'volunteers', volunteer_count,
    'absences', absence_count,
    'planned_links', jsonb_array_length(coalesce(p_plan->'links', '[]'::jsonb)),
    'planned_statuses', jsonb_array_length(coalesce(p_plan->'statuses', '[]'::jsonb)),
    'planned_availability', planned_availability,
    'applied_links', applied_links,
    'applied_statuses', applied_statuses,
    'applied_availability', applied_availability,
    'skipped_availability', case when sync_mode = 'live' then planned_availability - applied_availability else 0 end,
    'stored_absences', stored_absences
  );

  insert into public.volunteer_sync_runs (id, finished_at, mode, outcome, counts, changes)
  values (
    p_run_id, now(), sync_mode,
    case when sync_mode = 'live' then 'applied' else 'reported' end,
    run_counts, p_plan - 'absences'
  )
  on conflict (id) do update
    set finished_at = excluded.finished_at,
        mode = excluded.mode,
        outcome = excluded.outcome,
        counts = excluded.counts,
        changes = excluded.changes;

  update public.volunteer_sync_state
  set last_good_at = now(),
      last_good_volunteer_count = case when volunteer_count > 0 then volunteer_count else last_good_volunteer_count end,
      last_good_absence_count = case when absence_count > 0 then absence_count else last_good_absence_count end,
      consecutive_failures = 0,
      consecutive_count_drop_failures = 0,
      lock_until = null,
      lock_run_id = null
  where id;

  return run_counts;
end;
$$;

-- Logs a failed run, frees the lock and returns the number of failures in a row.
-- p_count_drop is true when the run failed the below-half safety check; only those runs count
-- toward accepting a lower count as the new normal.
-- Returns null and changes nothing when this run no longer holds the lock.
-- The first version took two arguments; drop it so a two-argument call is not ambiguous.
drop function if exists public.volunteer_sync_fail(uuid, text);
create or replace function public.volunteer_sync_fail(p_run_id uuid, p_reason text, p_count_drop boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  state_row public.volunteer_sync_state%rowtype;
begin
  select * into state_row from public.volunteer_sync_state where id for update;

  if state_row.lock_run_id is distinct from p_run_id then
    return null;
  end if;

  update public.volunteer_sync_state
  set consecutive_failures = consecutive_failures + 1,
      consecutive_count_drop_failures = consecutive_count_drop_failures + case when p_count_drop then 1 else 0 end,
      lock_until = null,
      lock_run_id = null
  where id
  returning consecutive_failures into state_row.consecutive_failures;

  update public.volunteer_sync_runs
  set finished_at = now(), outcome = 'failed', error = left(p_reason, 500)
  where id = p_run_id;

  return state_row.consecutive_failures;
end;
$$;

revoke all on function public.volunteer_sync_begin() from public, anon, authenticated;
grant execute on function public.volunteer_sync_begin() to service_role;

revoke all on function public.volunteer_sync_apply(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.volunteer_sync_apply(uuid, jsonb) to service_role;

revoke all on function public.volunteer_sync_fail(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.volunteer_sync_fail(uuid, text, boolean) to service_role;
