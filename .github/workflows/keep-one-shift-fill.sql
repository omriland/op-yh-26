-- Runs in the same transaction as the shift-lead replay.
-- That replay creates the 13-argument save_shift_born_event_fill beside the
-- 14-argument one already in production (p_on_site_patrol), and it restores
-- shift_born_event_is_empty without on_site_patrol. Leave one save function,
-- and keep a filled ניידת במקום from counting as an empty event.
-- Does not drop the 14-argument function, the new delete_empty_shift_event,
-- bus_lane_location, or on_site_patrol.

do $guard$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'save_shift_born_event_fill'
      and pg_get_function_identity_arguments(p.oid) like '%p_on_site_patrol text%'
  ) then
    drop function if exists public.save_shift_born_event_fill(
      uuid,
      timestamp with time zone,
      text,
      text,
      boolean,
      text,
      jsonb,
      boolean,
      uuid,
      text,
      jsonb,
      boolean,
      uuid
    );
  end if;
end
$guard$;

create or replace function public.shift_born_event_is_empty(p_event_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.events e
    where e.id = p_event_id
      and e.origin = 'shift'
      and (
        nullif(trim(coalesce(e.police_event_id, '')), '') is not null
        or nullif(trim(coalesce(e.treatment_detail, '')), '') is not null
        or nullif(trim(coalesce(e.treatment_notes, '')), '') is not null
        or nullif(trim(coalesce(e.on_site_patrol, '')), '') is not null
        or e.road_id is not null
        or nullif(trim(coalesce(e.location, '')), '') is not null
        or e.emergency_means
        or exists (
          select 1
          from public.event_treated_vehicles tv
          where tv.event_id = e.id
        )
        or exists (
          select 1
          from public.event_treated_plates tp
          where tp.event_id = e.id
        )
        or exists (
          select 1
          from public.event_media m
          where m.event_id = e.id
        )
      )
  );
$$;
