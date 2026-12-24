-- Treated vehicles get a plate type.
--
--   yellow           a civil plate, as every plate was until now: 12-345-67
--   military         צ-1234567
--   police           מ-1234567
--   military_police  מצ-1234567
--   embassy          up to 11 letters and digits: CD1234521
--   engineering      צמ״ה, digits only: 1234567
--
-- plate_number holds the plate as it is read, fixed letters included. plate_digits, the
-- unique indexes on it, search and the photo links do not change: the same digits still
-- cannot be added twice to one report, whatever the type.
--
-- Clients that do not know the type (the installed Android and iPhone apps, a web tab
-- opened before the release) save a report by deleting its plates and inserting them
-- again without plate_type. So the type of each removed plate that is not yellow is held
-- for an hour by owner and exact plate_number, and an insert without a type gets it back.
-- With nothing held, the type is read from the letters, and else it is yellow.
--
-- Recreates save_shift_born_event_fill from 20261220120000_shift_reopen_for_crew.sql, with
-- plate_type added to the plate insert and nothing else changed. The deploy replays older
-- bodies of it on every run, so this file runs after that file's step. The next change to
-- the function must start from this file.
-- Idempotent.

-- The default fills the existing rows without firing the row triggers. It is dropped so
-- that a missing type reaches the trigger as null.
alter table public.event_treated_plates
  add column if not exists plate_type text not null default 'yellow';
alter table public.event_treated_plates
  alter column plate_type drop default;

-- No foreign keys: deleting an event cascades to its plates, and a hold written then
-- would point at a row that is already gone.
create table if not exists public.event_treated_plate_type_holds (
  owner_id uuid not null,
  plate_number text not null,
  plate_type text not null,
  held_at timestamptz not null default now(),
  primary key (owner_id, plate_number)
);

alter table public.event_treated_plate_type_holds enable row level security;
revoke all on table public.event_treated_plate_type_holds from public, anon, authenticated;

create or replace function public.treated_plate_fits_type(p_type text, p_number text)
returns boolean
language sql
immutable
as $$
  select case p_type
    when 'yellow' then true
    when 'military' then p_number ~ '^צ-[0-9]{3,8}$'
    when 'police' then p_number ~ '^מ-[0-9]{3,8}$'
    when 'military_police' then p_number ~ '^מצ-[0-9]{3,8}$'
    when 'embassy' then p_number ~ '^[0-9A-Zא-ת]{1,11}$' and p_number ~ '[0-9]'
    when 'engineering' then p_number ~ '^[0-9]{3,8}$'
    else false
  end;
$$;

create or replace function public.normalize_treated_plate(p_type text, p_raw text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_type
    when 'military' then 'צ-' || digits
    when 'police' then 'מ-' || digits
    when 'military_police' then 'מצ-' || digits
    when 'engineering' then digits
    when 'embassy' then upper(regexp_replace(p_raw, '[^0-9A-Za-zא-ת]', '', 'g'))
    else public.normalize_plate_number(p_raw)
  end
  from (select regexp_replace(p_raw, '[^0-9]', '', 'g')) as d(digits);
$$;

-- The type a plate's own letters show. A number without letters is yellow.
create or replace function public.treated_plate_type_from_letters(p_number text)
returns text
language sql
immutable
set search_path = public
as $$
  select coalesce(
    (
      select t
      from unnest(array['military', 'police', 'military_police']) as t
      where public.treated_plate_fits_type(t, p_number)
    ),
    case
      when p_number ~ '[A-Zא-ת]' and public.treated_plate_fits_type('embassy', p_number) then 'embassy'
      else 'yellow'
    end
  );
$$;

create or replace function public.hold_treated_plate_type()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.plate_type <> 'yellow' then
    insert into public.event_treated_plate_type_holds (owner_id, plate_number, plate_type)
    values (coalesce(old.event_responder_id, old.event_id), old.plate_number, old.plate_type)
    on conflict (owner_id, plate_number)
      do update set plate_type = excluded.plate_type, held_at = excluded.held_at;
  end if;
  return old;
end;
$$;

create or replace function public.event_treated_plates_normalize_plate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_number text := btrim(new.plate_number);
begin
  if new.plate_type is null then
    delete from public.event_treated_plate_type_holds
    where held_at < now() - interval '1 hour';

    delete from public.event_treated_plate_type_holds
    where owner_id = coalesce(new.event_responder_id, new.event_id)
      and plate_number = v_number
    returning plate_type into new.plate_type;

    new.plate_type := coalesce(new.plate_type, public.treated_plate_type_from_letters(v_number));
  else
    -- The sender knows the type, so an older one held for these digits no longer counts.
    delete from public.event_treated_plate_type_holds
    where owner_id = coalesce(new.event_responder_id, new.event_id)
      and regexp_replace(plate_number, '[^0-9]', '', 'g') = regexp_replace(v_number, '[^0-9]', '', 'g');
  end if;

  new.plate_number := public.normalize_treated_plate(new.plate_type, v_number);
  return new;
end;
$$;

revoke all on function public.hold_treated_plate_type() from public, anon, authenticated;
revoke all on function public.event_treated_plates_normalize_plate() from public, anon, authenticated;

drop trigger if exists event_treated_plates_hold_type on public.event_treated_plates;
create trigger event_treated_plates_hold_type
  before delete on public.event_treated_plates
  for each row
  execute function public.hold_treated_plate_type();

drop trigger if exists event_treated_plates_normalize_plate on public.event_treated_plates;
create trigger event_treated_plates_normalize_plate
  before insert or update of plate_number, plate_type on public.event_treated_plates
  for each row
  execute function public.event_treated_plates_normalize_plate();

alter table public.event_treated_plates
  drop constraint if exists event_treated_plates_number_fits_type;
alter table public.event_treated_plates
  add constraint event_treated_plates_number_fits_type
  check (public.treated_plate_fits_type(plate_type, plate_number));

create or replace function public.save_shift_born_event_fill(
  p_event_id uuid,
  p_expected_updated_at timestamp with time zone,
  p_police_event_id text,
  p_treatment_detail text,
  p_emergency_means boolean,
  p_treatment_notes text,
  p_treated jsonb,
  p_complete boolean,
  p_road_id uuid default null::uuid,
  p_location text default null::text,
  p_plates jsonb default '[]'::jsonb,
  p_reopen boolean default false,
  p_shift_lead_id uuid default null::uuid,
  p_on_site_patrol text default null::text
)
returns timestamp with time zone
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_is_lead boolean;
  v_updated int;
  v_row jsonb;
  v_location text := nullif(trim(coalesce(p_location, '')), '');
  v_place_kept boolean;
  v_sort int := 0;
  v_shift_is_live boolean;
  v_reopen boolean;
  v_new_lead uuid;
  v_on_site_patrol text;
  v_window_reopened boolean;
begin
  if auth.uid() is null then
    raise exception 'אין הרשאה';
  end if;

  select * into v_event from public.events where id = p_event_id;
  if not found or v_event.origin is distinct from 'shift' then
    raise exception 'אין הרשאה';
  end if;

  v_is_lead := public.is_shift_unrestricted_user();

  select s.starts_at is not null, public.shift_reopen_active(s.id)
    into v_shift_is_live, v_window_reopened
  from public.shifts s
  where s.id = v_event.shift_id;
  v_shift_is_live := coalesce(v_shift_is_live, false);
  v_window_reopened := coalesce(v_window_reopened, false);

  v_reopen := (v_shift_is_live or v_window_reopened)
    and p_reopen
    and not p_complete
    and v_event.status = 'done';

  if not v_is_lead then
    if not exists (
      select 1
      from public.event_responders er
      where er.event_id = p_event_id and er.responder_id = auth.uid()
    ) then
      raise exception 'אין הרשאה';
    end if;

    if v_shift_is_live then
      if not public.shift_open_for_crew(v_event.shift_id) then
        perform public.raise_crew_window_closed(v_event.shift_id);
      end if;
    else
      if exists (
        select 1
        from public.shifts s
        where s.id = v_event.shift_id
          and s.shift_date > (timezone('Asia/Jerusalem', now()))::date
      ) then
        raise exception 'ניתן לתעד החל מתאריך המשמרת.';
      end if;
      if not v_window_reopened
         and exists (
           select 1
           from public.shifts s
           where s.id = v_event.shift_id
             and (timezone('Asia/Jerusalem', now()))::date > s.shift_date + 30
         ) then
        perform public.raise_crew_window_closed(v_event.shift_id);
      end if;
      if v_event.status = 'done' and not v_window_reopened then
        raise exception 'התיעוד כבר הושלם. רק אחמ״ש יכול לערוך.';
      end if;
    end if;
  end if;

  -- A cancelled event stays cancelled: no reopening and no treated vehicles.
  if v_event.is_cancelled
     and (
       p_reopen
       or exists (
         select 1
         from jsonb_array_elements(coalesce(p_treated, '[]'::jsonb)) t
         where coalesce((t->>'quantity')::int, 0) > 0
       )
     ) then
    raise exception 'event_cancelled';
  end if;

  if p_reopen and not v_reopen then
    raise exception 'לא ניתן לפתוח מחדש את האירוע.';
  end if;

  v_new_lead := public.checked_shift_born_lead_change(p_event_id, v_event.shift_lead_id, p_shift_lead_id);

  v_place_kept :=
    v_event.road_id is not distinct from p_road_id
    and v_event.location is not distinct from v_location;

  -- Null means the caller does not know the field (leave it). A string, including
  -- empty, is what the report form is holding now.
  v_on_site_patrol := case
    when p_on_site_patrol is null then v_event.on_site_patrol
    else nullif(left(btrim(p_on_site_patrol), 16), '')
  end;

  update public.events
  set
    shift_lead_id = coalesce(v_new_lead, shift_lead_id),
    police_event_id = nullif(trim(coalesce(p_police_event_id, '')), ''),
    treatment_detail = nullif(trim(coalesce(p_treatment_detail, '')), ''),
    emergency_means = coalesce(p_emergency_means, false),
    treatment_notes = nullif(trim(coalesce(p_treatment_notes, '')), ''),
    road_id = p_road_id,
    location = v_location,
    on_site_patrol = v_on_site_patrol,
    location_place_id = case when v_place_kept then location_place_id else null end,
    location_lat = case when v_place_kept then location_lat else null end,
    location_lng = case when v_place_kept then location_lng else null end,
    last_saved_by = auth.uid(),
    status = case
      when p_complete then 'done'::public.event_status
      when v_reopen then 'in_progress'::public.event_status
      else status
    end,
    updated_at = now()
  where id = p_event_id
    and updated_at = p_expected_updated_at;

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'מישהו שמר לפניך — רעננו';
  end if;

  delete from public.event_treated_vehicles where event_id = p_event_id;

  if p_treated is not null then
    for v_row in select * from jsonb_array_elements(p_treated)
    loop
      if coalesce((v_row->>'quantity')::int, 0) > 0 and (v_row->>'vehicle_kind_id') is not null then
        insert into public.event_treated_vehicles (event_id, vehicle_kind_id, quantity)
        values (
          p_event_id,
          (v_row->>'vehicle_kind_id')::uuid,
          (v_row->>'quantity')::int
        );
      end if;
    end loop;
  end if;

  delete from public.event_treated_plates where event_id = p_event_id;

  if p_plates is not null then
    for v_row in select * from jsonb_array_elements(p_plates)
    loop
      if nullif(trim(coalesce(v_row->>'plate_number', '')), '') is not null then
        insert into public.event_treated_plates (
          event_id, plate_number, plate_type, model, color, left_where, manufacturer, logo_slug, sort_order
        )
        values (
          p_event_id,
          trim(v_row->>'plate_number'),
          nullif(trim(coalesce(v_row->>'plate_type', '')), ''),
          nullif(trim(coalesce(v_row->>'model', '')), ''),
          nullif(trim(coalesce(v_row->>'color', '')), ''),
          nullif(trim(coalesce(v_row->>'left_where', '')), ''),
          nullif(trim(coalesce(v_row->>'manufacturer', '')), ''),
          nullif(trim(coalesce(v_row->>'logo_slug', '')), ''),
          v_sort
        );
        v_sort := v_sort + 1;
      end if;
    end loop;
  end if;

  if p_complete then
    update public.event_responders
    set status = 'done', updated_at = now()
    where event_id = p_event_id;
  elsif v_reopen then
    update public.event_responders
    set status = 'pending', updated_at = now()
    where event_id = p_event_id;
  end if;

  return (select updated_at from public.events where id = p_event_id);
end;
$$;

revoke all on function public.save_shift_born_event_fill(
  uuid, timestamp with time zone, text, text, boolean, text, jsonb, boolean, uuid, text, jsonb, boolean, uuid, text
) from public, anon;
grant execute on function public.save_shift_born_event_fill(
  uuid, timestamp with time zone, text, text, boolean, text, jsonb, boolean, uuid, text, jsonb, boolean, uuid, text
) to authenticated;
