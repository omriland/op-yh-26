-- Opening fuel balances (יתרות) carried over from the old system.
-- Admin-only: admins can read, no client role can write. Rows are loaded by a
-- separate data migration. Safe to run more than once.

create table if not exists public.fuel_legacy_balances (
  responder_id uuid primary key references public.profiles(id) on delete cascade,
  balance_km numeric not null default 0,
  legacy_callsign text,
  opens_year int not null,
  opens_quarter int not null check (opens_quarter between 1 and 4),
  created_at timestamptz not null default now()
);

alter table public.fuel_legacy_balances enable row level security;

drop policy if exists fuel_legacy_balances_admin_select on public.fuel_legacy_balances;
create policy fuel_legacy_balances_admin_select on public.fuel_legacy_balances
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

-- Belt and braces: no write policy exists, and the write grants are removed too.
revoke insert, update, delete, truncate on public.fuel_legacy_balances from anon, authenticated;
