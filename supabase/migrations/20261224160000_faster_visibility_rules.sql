-- The same rows as before for everyone, read faster. No policy gains or loses a row.
--
-- Two things made app_search slow, and it hit the 8 second limit for every responder
-- who typed a name or free words:
-- * profiles asked "do we share an event or a shift?" again for every profile, and each
--   time read every row of event_responders: about 17 seconds for 170 profiles. The
--   people a responder may see are now found once per query.
-- * the role checks ran once per row. (select has_role(...)) runs once per query, the
--   form the shifts policies already use. The same goes for (select auth.uid()).
--
-- The tables inside each rule keep their own RLS, as in the old form.

-- Gives up instead of holding everyone in line behind a slow query. Run it again if so.
begin;
set local lock_timeout = '3s';

alter policy profiles_select_unit_visibility on public.profiles
using (
  id = (select auth.uid())
  or (select public.has_role(auth.uid(), 'admin'::public.app_role))
  or (select public.has_role(auth.uid(), 'shift_lead'::public.app_role))
  or id in (
    select e.shift_lead_id
    from public.event_responders mine
    join public.events e on e.id = mine.event_id
    where mine.responder_id = (select auth.uid())
    union all
    select peer.responder_id
    from public.event_responders mine
    join public.events e on e.id = mine.event_id
    join public.event_responders peer on peer.event_id = e.id
    where mine.responder_id = (select auth.uid())
    union all
    select s.shift_lead_id
    from public.shift_responders mine
    join public.shifts s on s.id = mine.shift_id
    where mine.responder_id = (select auth.uid())
    union all
    select peer.responder_id
    from public.shift_responders mine
    join public.shifts s on s.id = mine.shift_id
    join public.shift_responders peer on peer.shift_id = s.id
    where mine.responder_id = (select auth.uid())
  )
);

alter policy events_select on public.events
using (
  (select public.has_role(auth.uid(), 'admin'::public.app_role))
  or (select public.has_role(auth.uid(), 'shift_lead'::public.app_role))
  or exists (
    select 1
    from public.event_responders er
    where er.event_id = events.id and er.responder_id = (select auth.uid())
  )
);

alter policy event_responders_select on public.event_responders
using (
  (select public.has_role(auth.uid(), 'admin'::public.app_role))
  or (select public.has_role(auth.uid(), 'shift_lead'::public.app_role))
  or responder_id = (select auth.uid())
  or public.is_assigned_to_event(event_id)
);

alter policy event_secondary_leads_select on public.event_secondary_leads
using (
  (select public.has_role(auth.uid(), 'admin'::public.app_role))
  or (select public.has_role(auth.uid(), 'super_admin'::public.app_role))
  or (select public.has_role(auth.uid(), 'shift_lead'::public.app_role))
  or exists (
    select 1
    from public.event_responders er
    where er.event_id = event_secondary_leads.event_id and er.responder_id = (select auth.uid())
  )
);

alter policy treated_plates_select on public.event_treated_plates
using (
  (
    event_responder_id is not null
    and exists (
      select 1
      from public.event_responders er
      where er.id = event_treated_plates.event_responder_id
        and (
          (select public.has_role(auth.uid(), 'admin'::public.app_role))
          or (select public.has_role(auth.uid(), 'shift_lead'::public.app_role))
          or er.responder_id = (select auth.uid())
          or public.is_assigned_to_event(er.event_id)
        )
    )
  )
  or (
    event_id is not null
    and exists (
      select 1
      from public.events e
      where e.id = event_treated_plates.event_id
        and (
          (select public.has_role(auth.uid(), 'admin'::public.app_role))
          or (select public.has_role(auth.uid(), 'shift_lead'::public.app_role))
          or public.is_assigned_to_event(e.id)
        )
    )
  )
);

commit;
