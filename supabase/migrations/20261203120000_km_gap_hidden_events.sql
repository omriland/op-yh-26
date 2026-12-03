-- פערי ק״מ בין אחמ״ש למתנדב: "השארת ק״מ אחמ״ש" hides an event from that report.
--
-- One row per hidden event. Hiding changes nothing else: event_responders.total_km
-- (the אחמ״ש's km) and the odometers stay as they are. Admin and super admin only,
-- the same audience as the report. There is no client update or delete: a hidden
-- event stays hidden. A deleted event takes its row with it (on delete cascade).
--
-- Re-runnable. The Deploy Edge Functions workflow applies it after the other
-- standalone files; nothing it replaces touches this table.

create table if not exists public.km_gap_hidden_events (
  event_id uuid primary key references public.events (id) on delete cascade,
  hidden_by uuid default auth.uid() references public.profiles (id) on delete set null,
  hidden_at timestamptz not null default now()
);

alter table public.km_gap_hidden_events enable row level security;

revoke all on table public.km_gap_hidden_events from public, anon, authenticated;
grant select on table public.km_gap_hidden_events to authenticated;
grant insert (event_id) on table public.km_gap_hidden_events to authenticated;

drop policy if exists km_gap_hidden_events_select on public.km_gap_hidden_events;
create policy km_gap_hidden_events_select on public.km_gap_hidden_events
  for select to authenticated
  using (
    public.has_role((select auth.uid()), 'admin')
    or public.has_role((select auth.uid()), 'super_admin')
  );

drop policy if exists km_gap_hidden_events_insert on public.km_gap_hidden_events;
create policy km_gap_hidden_events_insert on public.km_gap_hidden_events
  for insert to authenticated
  with check (
    public.has_role((select auth.uid()), 'admin')
    or public.has_role((select auth.uid()), 'super_admin')
  );

comment on table public.km_gap_hidden_events is
  'Events an admin hid from the km-gap report (פערי ק״מ בין אחמ״ש למתנדב) with השארת ק״מ אחמ״ש. Hiding never changes any kilometers.';
