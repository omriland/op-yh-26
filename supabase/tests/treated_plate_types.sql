-- Checks for 20261224120000_treated_plate_types.sql.
--
-- For a throwaway local Postgres only, never for the Supabase project. It builds a small
-- stand-in schema (only the tables and helpers the migration reads), loads the real plate
-- normalizer, photo-link and plate-type files, then checks the behaviour. Run from the
-- repository root:
--
--   createdb plate_check && psql -v ON_ERROR_STOP=1 -d plate_check -f supabase/tests/treated_plate_types.sql
--
-- Each check raises an exception when the behaviour is wrong and prints a notice when it is right.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;

create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select '00000000-0000-0000-0000-000000000001'::uuid
$$;

create type public.event_status as enum ('draft', 'in_progress', 'partial', 'done');
create type public.participation_status as enum ('pending', 'in_progress', 'done');

create table public.shifts (id uuid primary key default gen_random_uuid(), shift_date date, starts_at timestamptz);
create table public.events (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid references public.shifts (id),
  origin text not null default 'shift',
  status public.event_status not null default 'in_progress',
  is_cancelled boolean not null default false,
  shift_lead_id uuid,
  police_event_id text,
  treatment_detail text,
  emergency_means boolean,
  treatment_notes text,
  road_id uuid,
  location text,
  on_site_patrol text,
  location_place_id text,
  location_lat double precision,
  location_lng double precision,
  last_saved_by uuid,
  updated_at timestamptz not null default now()
);
create table public.event_responders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  responder_id uuid,
  vehicle_plate text,
  status public.participation_status not null default 'pending',
  updated_at timestamptz not null default now()
);
create table public.event_treated_vehicles (event_id uuid not null, vehicle_kind_id uuid not null, quantity int not null);

-- The plates table as production has it before the migration.
create table public.event_treated_plates (
  id uuid primary key default gen_random_uuid(),
  event_responder_id uuid references public.event_responders (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  plate_number text not null,
  plate_digits text generated always as (regexp_replace(plate_number, '\D', '', 'g')) stored,
  model text,
  color text,
  left_where text,
  manufacturer text,
  logo_slug text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create unique index event_treated_plates_responder_digits_uidx
  on public.event_treated_plates (event_responder_id, plate_digits) where event_responder_id is not null;
create unique index event_treated_plates_event_digits_uidx
  on public.event_treated_plates (event_id, plate_digits) where event_id is not null;
grant select, insert, update, delete on public.event_treated_plates to authenticated;

create table public.event_media (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade
);
create table public.event_media_plates (
  media_id uuid not null references public.event_media (id) on delete cascade,
  treated_plate_id uuid not null references public.event_treated_plates (id) on delete cascade,
  primary key (media_id, treated_plate_id)
);

-- Same body as 20260816210000_revert_event_id_hyphens_normalize_plates.sql.
create function public.normalize_plate_number(raw text) returns text language sql immutable as $$
  select case
    when length(d) = 7 then substr(d, 1, 2) || '-' || substr(d, 3, 3) || '-' || substr(d, 6, 2)
    when length(d) = 8 then substr(d, 1, 3) || '-' || substr(d, 4, 2) || '-' || substr(d, 6, 3)
    else nullif(trim(coalesce(raw, '')), '')
  end
  from (select regexp_replace(coalesce(raw, ''), '\D', '', 'g')) as normalized(d);
$$;

-- Stand-ins for the helpers save_shift_born_event_fill calls: the caller is a lead.
create function public.is_shift_unrestricted_user() returns boolean language sql as $$ select true $$;
create function public.shift_reopen_active(uuid) returns boolean language sql as $$ select false $$;
create function public.checked_shift_born_lead_change(uuid, uuid, uuid) returns uuid language sql as $$ select null::uuid $$;

-- A plate saved before the migration.
insert into public.events (id) values ('00000000-0000-0000-0000-0000000000e0');
insert into public.event_treated_plates (event_id, plate_number)
values ('00000000-0000-0000-0000-0000000000e0', '12-345-67');
insert into public.event_treated_plates (event_id, plate_number, sort_order) values
  ('00000000-0000-0000-0000-0000000000e0', '76-543', 1),
  ('00000000-0000-0000-0000-0000000000e0', '123-456', 2),
  ('00000000-0000-0000-0000-0000000000e0', '713-86-301', 3);

\ir ../migrations/20261103190000_media_plate_links_survive_save.sql
\ir ../migrations/20261224120000_treated_plate_types.sql
-- The deploy runs the file on every push.
\ir ../migrations/20261224120000_treated_plate_types.sql

create function pg_temp.new_report() returns uuid language plpgsql as $$
declare
  v_event uuid;
  v_report uuid;
begin
  insert into public.events default values returning id into v_event;
  insert into public.event_responders (event_id) values (v_event) returning id into v_report;
  return v_report;
end $$;

-- What an installed phone app does on save: delete, then insert what it loaded, no type.
create function pg_temp.save_from_old_app(p_report uuid) returns void language plpgsql as $$
declare
  v_numbers text[];
begin
  select array_agg(plate_number order by sort_order) into v_numbers
  from public.event_treated_plates where event_responder_id = p_report;
  delete from public.event_treated_plates where event_responder_id = p_report;
  insert into public.event_treated_plates (event_responder_id, plate_number, sort_order)
  select p_report, n, i from unnest(v_numbers) with ordinality as u(n, i);
end $$;

create function pg_temp.plates_of(p_owner uuid) returns text language sql as $$
  select string_agg(plate_type || ' ' || plate_number, ', ' order by sort_order)
  from public.event_treated_plates where p_owner in (event_responder_id, event_id);
$$;

create function pg_temp.same(actual text, expected text, label text) returns void language plpgsql as $$
begin
  if actual is distinct from expected then
    raise exception '%: expected [%], got [%]', label, expected, actual;
  end if;
end $$;

create function pg_temp.refused(p_type text, p_number text) returns boolean language plpgsql as $$
begin
  insert into public.event_treated_plates (event_responder_id, plate_type, plate_number)
  values (pg_temp.new_report(), p_type, p_number);
  return false;
exception when check_violation then
  return true;
end $$;

do $$
declare
  every_type constant text :=
    'yellow 12-345-67, military צ-7654321, police מ-123, military_police מצ-55555, embassy CD1234521, engineering 87654321';
  report uuid := pg_temp.new_report();
  other uuid;
  shift_event uuid;
  photo uuid;
  saved_at timestamptz;
begin
  -- 1. Plates saved before the migration are yellow and keep their number.
  perform pg_temp.same(pg_temp.plates_of('00000000-0000-0000-0000-0000000000e0'), 
    'yellow 12-345-67, yellow 76-543, yellow 123-456, yellow 713-86-301', 'old plates');
  raise notice 'check 1 ok';

  -- 2. Each type is stored with its letters, from bare digits or from the full number.
  insert into public.event_treated_plates (event_responder_id, plate_type, plate_number, sort_order) values
    (report, 'yellow', '1234567', 1),
    (report, 'military', '7654321', 2),
    (report, 'police', 'מ-123', 3),
    (report, 'military_police', '55555', 4),
    (report, 'embassy', 'cd 12345-21', 5),
    (report, 'engineering', '87654321', 6);
  perform pg_temp.same(pg_temp.plates_of(report), every_type, 'stored numbers');
  raise notice 'check 2 ok';

  -- 3. An old app's save keeps every type, also when it saves again.
  perform pg_temp.save_from_old_app(report);
  perform pg_temp.same(pg_temp.plates_of(report), every_type, 'first save from an old app');
  perform pg_temp.save_from_old_app(report);
  perform pg_temp.same(pg_temp.plates_of(report), every_type, 'second save from an old app');
  raise notice 'check 3 ok';

  -- 4. The same digits typed as a new yellow plate in an old app stay yellow.
  other := pg_temp.new_report();
  insert into public.event_treated_plates (event_responder_id, plate_type, plate_number) values
    (other, 'engineering', '7654321');
  delete from public.event_treated_plates where event_responder_id = other;
  insert into public.event_treated_plates (event_responder_id, plate_number) values (other, '76-543-21');
  perform pg_temp.same(pg_temp.plates_of(other), 'yellow 76-543-21', 'removed, then added as yellow');
  raise notice 'check 4 ok';

  -- 5. A type held for one report never reaches another one, and expires after an hour.
  delete from public.event_treated_plates where event_responder_id = report;
  other := pg_temp.new_report();
  insert into public.event_treated_plates (event_responder_id, plate_number) values (other, '87654321');
  perform pg_temp.same(pg_temp.plates_of(other), 'yellow 876-54-321', 'another report');
  update public.event_treated_plate_type_holds set held_at = now() - interval '61 minutes';
  insert into public.event_treated_plates (event_responder_id, plate_number) values (report, '87654321');
  perform pg_temp.same(pg_temp.plates_of(report), 'yellow 876-54-321', 'expired hold');
  raise notice 'check 5 ok';

  -- 6. With nothing held, the letters give the type.
  other := pg_temp.new_report();
  insert into public.event_treated_plates (event_responder_id, plate_number, sort_order) values
    (other, 'צ-7654321', 1), (other, 'מ-123', 2), (other, 'מצ-55555', 3), (other, 'CD1234521', 4);
  perform pg_temp.same(pg_temp.plates_of(other),
    'military צ-7654321, police מ-123, military_police מצ-55555, embassy CD1234521', 'type from letters');
  raise notice 'check 6 ok';

  -- 7. Numbers outside a type's rule, and unknown types, are refused.
  assert pg_temp.refused('military', '12'), '2 digits must be refused';
  assert pg_temp.refused('police', '123456789'), '9 digits must be refused';
  assert pg_temp.refused('engineering', '12'), '2 digits must be refused for engineering';
  assert pg_temp.refused('embassy', 'CD1234567890'), '12 characters must be refused';
  assert pg_temp.refused('embassy', 'ABCD'), 'an embassy number without a digit must be refused';
  assert pg_temp.refused('taxi', '1234567'), 'an unknown type must be refused';
  assert not pg_temp.refused('embassy', 'CD123456789'), '11 characters must be accepted';
  assert not pg_temp.refused('military', '123'), '3 digits must be accepted';
  raise notice 'check 7 ok';

  -- 8. The same digits still cannot be added twice to one report, whatever the type.
  begin
    insert into public.event_treated_plates (event_responder_id, plate_type, plate_number)
    values (other, 'police', '7654321');
    raise exception 'duplicate digits were accepted';
  exception when unique_violation then null;
  end;
  raise notice 'check 8 ok';

  -- 9. The shift event save stores the type it is sent, and keeps it when an old app leaves it out.
  insert into public.events (treatment_detail) values ('a') returning id, updated_at into shift_event, saved_at;
  perform public.save_shift_born_event_fill(
    shift_event, saved_at, null, 'a', false, null, '[]', false, null, null,
    '[{"plate_number": "87654321", "plate_type": "engineering", "left_where": "x"}, {"plate_number": "12-345-67", "plate_type": "yellow"}]');
  perform pg_temp.same(pg_temp.plates_of(shift_event), 'engineering 87654321, yellow 12-345-67', 'shift event save');
  insert into public.event_media (event_id) values (shift_event) returning id into photo;
  insert into public.event_media_plates (media_id, treated_plate_id)
  select photo, id from public.event_treated_plates where event_id = shift_event and plate_type = 'engineering';
  perform public.save_shift_born_event_fill(
    shift_event, saved_at, null, 'a', false, null, '[]', false, null, null,
    '[{"plate_number": "87654321"}, {"plate_number": "12-345-67"}]');
  perform pg_temp.same(pg_temp.plates_of(shift_event), 'engineering 87654321, yellow 12-345-67', 'shift event save, no type');
  assert exists (
    select 1 from public.event_media_plates mp
    join public.event_treated_plates tp on tp.id = mp.treated_plate_id
    where mp.media_id = photo and tp.plate_number = '87654321'), 'the photo link must survive the save';
  raise notice 'check 9 ok';

  -- 10. An event with typed plates and linked photos can be deleted.
  delete from public.event_media where event_id = shift_event;
  delete from public.events where id = shift_event;
  delete from public.events where id = (select event_id from public.event_responders where id = other);
  assert pg_temp.plates_of(shift_event) is null and pg_temp.plates_of(other) is null, 'plates must go with the event';
  raise notice 'check 10 ok';

  -- 11. A plate corrected to yellow by a typed save stays yellow after an old app's save.
  other := pg_temp.new_report();
  insert into public.event_treated_plates (event_responder_id, plate_type, plate_number) values (other, 'engineering', '123456');
  delete from public.event_treated_plates where event_responder_id = other;
  insert into public.event_treated_plates (event_responder_id, plate_type, plate_number) values (other, 'yellow', '123456');
  perform pg_temp.save_from_old_app(other);
  perform pg_temp.same(pg_temp.plates_of(other), 'yellow 123456', 'corrected to yellow');
  raise notice 'check 11 ok';

  -- 12. Changing the type or the number of a saved plate rewrites the number.
  update public.event_treated_plates set plate_type = 'military' where event_responder_id = other;
  perform pg_temp.same(pg_temp.plates_of(other), 'military צ-123456', 'type changed');
  update public.event_treated_plates set plate_number = '777' where event_responder_id = other;
  perform pg_temp.same(pg_temp.plates_of(other), 'military צ-777', 'number changed');
  raise notice 'check 12 ok';
end $$;

-- 13. A signed-in client on an old app keeps the types, without any access to where they are held.
insert into public.events (id) values ('00000000-0000-0000-0000-0000000000e1');
insert into public.event_treated_plates (event_id, plate_type, plate_number)
values ('00000000-0000-0000-0000-0000000000e1', 'engineering', '4445556');
set role authenticated;
do $$
declare
  removed int;
begin
  assert not has_table_privilege('public.event_treated_plate_type_holds', 'select'), 'holds must not be readable';
  delete from public.event_treated_plates where event_id = '00000000-0000-0000-0000-0000000000e1';
  get diagnostics removed = row_count;
  assert removed = 1, 'the plate must be there to remove';
  insert into public.event_treated_plates (event_id, plate_number)
  values ('00000000-0000-0000-0000-0000000000e1', '4445556');
end $$;
reset role;
do $$
begin
  perform pg_temp.same(pg_temp.plates_of('00000000-0000-0000-0000-0000000000e1'), 'engineering 4445556', 'signed-in client');
  raise notice 'check 13 ok';
end $$;
