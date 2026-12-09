-- Super admin gets the same access to shifts as admin and shift lead.
--
-- The ten policies below checked only admin and shift_lead, so an account that
-- is only super_admin could not open, edit or fill in a shift. Each policy is
-- recreated with super_admin added to the admin / shift_lead condition. Every
-- other branch (the assigned-crew check) is kept word for word.
--
-- Scope: the five shift tables, plus one extra read-only policy on profiles,
-- vehicles, events, event_responders, event_treated_vehicles and
-- event_treated_plates. Those policies only add rows for super_admin; the
-- existing rules on these tables are not changed. Without them a super admin
-- would see crew as unnamed volunteers, no personal cars and no shift events.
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

drop policy if exists profiles_select_super_admin on public.profiles;

create policy profiles_select_super_admin on public.profiles
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
);

drop policy if exists vehicles_select_super_admin on public.vehicles;

create policy vehicles_select_super_admin on public.vehicles
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
);

drop policy if exists events_select_super_admin on public.events;

create policy events_select_super_admin on public.events
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
);

drop policy if exists event_responders_select_super_admin on public.event_responders;

create policy event_responders_select_super_admin on public.event_responders
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
);

drop policy if exists event_treated_vehicles_select_super_admin on public.event_treated_vehicles;

create policy event_treated_vehicles_select_super_admin on public.event_treated_vehicles
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
);

drop policy if exists event_treated_plates_select_super_admin on public.event_treated_plates;

create policy event_treated_plates_select_super_admin on public.event_treated_plates
for select to authenticated
using (
  (select public.has_role(auth.uid(), 'super_admin'))
);

commit;
