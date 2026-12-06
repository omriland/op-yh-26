-- פערי ק״מ בין אחמ״ש למתנדב: a gap under 10 km is settled by the database.
--
-- Gap = the volunteer's odometer km (odometer_end - odometer_start) minus the אחמ״ש's km
-- (total_km). On a done participation with all three numbers set, when 0 < gap < 10 the
-- saved total_km becomes the odometer km (the higher number is approved). It never lowers
-- total_km and never touches the odometers. Gap <= 0, gap >= 10, a null, or a status other
-- than done: nothing changes.
--
-- Guards on event_responders checked (all before-triggers fire in name order; none rejects
-- or undoes a change of a non-null total_km to another non-null value):
--   guard_fill_overdue_columns   only reacts to total_km going from null to a value
--   guard_freeze_columns         only resets the frozen_* flags
--   stamp_finalized_at           only reads status
--   reject_outdated_ios          rejects by User-Agent; an outdated iPhone is rejected
--                                before or after us alike, the trigger adds no new case
--   guard_prelaunch_write        blocks by caller, not by column
--   done-requires-km / set_locked_event_lead_km / shift_born hardening: these read
--                                total_km IS NULL on events or set it from null; a raise
--                                of an existing value does not touch them
-- The after-update freeze refresh (over 80 km) and the audit trigger still run on the
-- value this trigger writes. RLS and column grants only check the columns a client sets.
--
-- Re-runnable. The Deploy Edge Functions workflow applies it right after
-- 20261203120000_km_gap_hidden_events.sql, and it must land before the frontend report
-- filter that hides these rows.

create or replace function public.auto_approve_small_km_gap()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  -- Same limit as KM_GAP_AUTO_APPROVE_LIMIT in src/lib/kmDiscrepancyReport.ts. Change both.
  c_gap_limit constant numeric := 10;
  v_gap numeric;
begin
  if new.status = 'done'
    and new.total_km is not null
    and new.odometer_start is not null
    and new.odometer_end is not null
  then
    v_gap := (new.odometer_end - new.odometer_start) - new.total_km;
    if v_gap > 0 and v_gap < c_gap_limit then
      new.total_km := new.odometer_end - new.odometer_start;
      new.updated_at := now();
    end if;
  end if;
  return new;
end;
$$;

comment on function public.auto_approve_small_km_gap() is
  'Before insert/update on event_responders: when a done participation has an odometer km higher than the lead''s total_km by more than 0 and less than 10, sets total_km to the odometer km. Never lowers total_km.';

drop trigger if exists event_responders_km_gap_auto_approve on public.event_responders;
create trigger event_responders_km_gap_auto_approve
  before insert or update of total_km, odometer_start, odometer_end, status
  on public.event_responders
  for each row
  execute function public.auto_approve_small_km_gap();

-- One-time fix of the rows that already meet the rule. Goes through the trigger above, the
-- freeze refresh and the audit trigger, like the manual replace. 10 = the same limit.
-- A second run finds nothing left to change.
update public.event_responders
set total_km = odometer_end - odometer_start,
    updated_at = now()
where status = 'done'
  and total_km is not null
  and odometer_start is not null
  and odometer_end is not null
  and (odometer_end - odometer_start) - total_km > 0
  and (odometer_end - odometer_start) - total_km < 10;
