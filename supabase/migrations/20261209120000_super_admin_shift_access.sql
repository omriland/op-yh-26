-- Super admin gets the same access to shifts as admin and shift lead.
--
-- The ten policies below checked only admin and shift_lead, so an account that
-- is only super_admin could not open, edit or fill in a shift. Each policy is
-- recreated with super_admin added to the admin / shift_lead condition. Every
-- other branch (the assigned-crew check) is kept word for word.
--
-- Scope: this covers the five shift tables only. The read rules on events,
-- event_responders, event_treated_vehicles, event_treated_plates, profiles and
-- vehicles still allow only admin and shift_lead. A super admin who holds
-- neither role therefore does not yet see events, crew names or personal cars
-- on a shift. Those rules are settled before the shift form opens to super admins.
--
-- The deploy workflow runs this file on every deploy, after every replay. A later
-- migration that changes one of these ten rules is undone by this file, unless
-- that migration runs after the step "Apply super admin shift access".

begin;

set local lock_timeout = '5s';

drop policy if exists shifts_select on public.shifts;

create policy shifts_select on public.shifts
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
  or exists (
    select 1 from public.shift_responders sr
    where sr.shift_id = shifts.id and sr.responder_id = auth.uid()
  )
);

drop policy if exists shift_responders_select on public.shift_responders;

create policy shift_responders_select on public.shift_responders
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
  or public.is_assigned_to_shift(shift_id)
);

drop policy if exists shift_events_select on public.shift_events;

create policy shift_events_select on public.shift_events
for select to authenticated
using (
  exists (
    select 1 from public.shifts s
    where s.id = shift_events.shift_id
      and (
        (select public.has_role(auth.uid(), 'super_admin'))
        or (select public.has_role(auth.uid(), 'admin'))
        or (select public.has_role(auth.uid(), 'shift_lead'))
        or exists (
          select 1 from public.shift_responders sr
          where sr.shift_id = s.id and sr.responder_id = auth.uid()
        )
      )
  )
);

drop policy if exists shift_event_type_counts_select on public.shift_event_type_counts;

create policy shift_event_type_counts_select on public.shift_event_type_counts
for select to authenticated
using (
  exists (
    select 1 from public.shifts s
    where s.id = shift_event_type_counts.shift_id
      and (
        (select public.has_role(auth.uid(), 'super_admin'))
        or (select public.has_role(auth.uid(), 'admin'))
        or (select public.has_role(auth.uid(), 'shift_lead'))
        or exists (
          select 1 from public.shift_responders sr
          where sr.shift_id = s.id and sr.responder_id = auth.uid()
        )
      )
  )
);

drop policy if exists shift_treated_vehicle_counts_select on public.shift_treated_vehicle_counts;

create policy shift_treated_vehicle_counts_select on public.shift_treated_vehicle_counts
for select to authenticated
using (
  exists (
    select 1 from public.shifts s
    where s.id = shift_treated_vehicle_counts.shift_id
      and (
        (select public.has_role(auth.uid(), 'super_admin'))
        or (select public.has_role(auth.uid(), 'admin'))
        or (select public.has_role(auth.uid(), 'shift_lead'))
        or exists (
          select 1 from public.shift_responders sr
          where sr.shift_id = s.id and sr.responder_id = auth.uid()
        )
      )
  )
);

drop policy if exists shifts_update_lead_admin on public.shifts;

create policy shifts_update_lead_admin on public.shifts
for update to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
)
with check (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
);

drop policy if exists shift_responders_write_lead_admin on public.shift_responders;

create policy shift_responders_write_lead_admin on public.shift_responders
for all to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
)
with check (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
);

drop policy if exists shift_events_write_lead_admin on public.shift_events;

create policy shift_events_write_lead_admin on public.shift_events
for all to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
)
with check (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
);

drop policy if exists shift_event_type_counts_write_lead_admin on public.shift_event_type_counts;

create policy shift_event_type_counts_write_lead_admin on public.shift_event_type_counts
for all to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
)
with check (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
);

drop policy if exists shift_treated_vehicle_counts_write_lead_admin on public.shift_treated_vehicle_counts;

create policy shift_treated_vehicle_counts_write_lead_admin on public.shift_treated_vehicle_counts
for all to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
)
with check (
  (select public.has_role(auth.uid(), 'super_admin'))
  or (select public.has_role(auth.uid(), 'admin'))
  or (select public.has_role(auth.uid(), 'shift_lead'))
);

commit;
