-- The on-shift bar (web and Android) shows whatever shift my_current_shift returns. Until
-- now it returned a shift for 48 hours after its end, also when nothing was left to log.
--
-- An ended shift is now left out once its logging is complete:
--   * its status is closed (see refresh_shift_log_status), or
--   * it was driven in a private car and has shift-born events, all done. Its kilometres
--     are entered by a manager only, so its crew has nothing left to do.
-- A shift with no events and no kilometres stays: its crew may have forgotten to log it.
-- While a shift is running it is always returned. When the latest shift is left out, an
-- earlier one that still needs logging is returned in its place.
--
-- Recreates my_current_shift from 20261122120000_shift_live_events.sql, which the deploy
-- replays, so its workflow step must run after the last replay of that file. Changes no
-- data. Idempotent.

create or replace function public.shift_logging_complete(p_shift_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shifts s
    where s.id = p_shift_id
      and (
        s.status = 'closed'
        or (
          s.vehicle_type = 'personal'
          and exists (
            select 1 from public.events e
            where e.shift_id = s.id and e.origin = 'shift'
          )
          and not exists (
            select 1 from public.events e
            where e.shift_id = s.id and e.origin = 'shift' and e.status <> 'done'
          )
        )
      )
  );
$$;

revoke all on function public.shift_logging_complete(uuid) from public, anon, authenticated;

create or replace function public.my_current_shift()
returns table (
  id uuid,
  shift_kind public.shift_kind,
  shift_date date,
  starts_at timestamptz,
  ends_at timestamptz,
  vehicle_type public.shift_vehicle_type
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'אין הרשאה';
  end if;

  return query
  select s.id, s.shift_kind, s.shift_date, s.starts_at, s.ends_at, s.vehicle_type
  from public.shifts s
  join public.shift_responders sr on sr.shift_id = s.id
  where sr.responder_id = auth.uid()
    and s.starts_at is not null
    and now() >= s.starts_at
    and now() < s.ends_at + interval '48 hours'
    and (now() < s.ends_at or not public.shift_logging_complete(s.id))
  order by (now() >= s.ends_at), s.starts_at desc
  limit 1;
end;
$$;

revoke all on function public.my_current_shift() from public, anon;
grant execute on function public.my_current_shift() to authenticated;
