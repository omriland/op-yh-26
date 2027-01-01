-- Website crashes: one row per kind of crash, so the owner gets one email about it and not
-- one for every repeat. Written only by the crash-report edge function. Safe to re-run.

create table if not exists public.crash_reports (
  fingerprint text primary key,
  error text not null,
  page text not null,
  app_version text not null default '',
  signed_in boolean not null default false,
  times_seen integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  emailed_at timestamptz
);

comment on table public.crash_reports is
  'Kinds of website crashes and when the owner was last emailed about each. Service-role only; emails, phones, ids and Hebrew text are removed before saving.';

alter table public.crash_reports enable row level security;
revoke all on public.crash_reports from public, anon, authenticated;
grant select, insert, update, delete on public.crash_reports to service_role;

-- Counts one crash and says whether to email about it now. A crash that keeps happening is
-- emailed again after a week. Anyone can reach the edge function, so the limits are here:
-- 20 emails and 200 new kinds of crash a day from signed-in people, and separately 5 and 50
-- from everyone else. Junk from outside cannot use up the turns of real users.
create or replace function public.claim_crash_email(
  p_fingerprint text,
  p_error text,
  p_page text,
  p_version text,
  p_signed_in boolean
)
returns table (should_email boolean, times_seen integer)
language plpgsql
set search_path = public
as $$
declare
  crash public.crash_reports;
  may_email boolean;
  max_emails constant integer := case when p_signed_in then 20 else 5 end;
  max_new_kinds constant integer := case when p_signed_in then 200 else 50 end;
begin
  perform pg_advisory_xact_lock(hashtext('claim_crash_email'));

  delete from public.crash_reports as old
  where old.last_seen_at < now() - interval '180 days';

  update public.crash_reports as known
  set times_seen = known.times_seen + 1,
      last_seen_at = now(),
      app_version = p_version,
      signed_in = known.signed_in or p_signed_in
  where known.fingerprint = p_fingerprint
  returning known.* into crash;

  if not found then
    if (select count(*) from public.crash_reports as recent
        where recent.signed_in = p_signed_in
          and recent.first_seen_at > now() - interval '1 day') >= max_new_kinds then
      return query select false, 0;
      return;
    end if;
    insert into public.crash_reports (fingerprint, error, page, app_version, signed_in)
    values (p_fingerprint, p_error, p_page, p_version, p_signed_in)
    returning * into crash;
  end if;

  may_email := (crash.emailed_at is null or crash.emailed_at < now() - interval '1 week')
    and (select count(*) from public.crash_reports as sent
         where sent.signed_in = p_signed_in
           and sent.emailed_at > now() - interval '1 day') < max_emails;

  if may_email then
    update public.crash_reports as claimed
    set emailed_at = now()
    where claimed.fingerprint = p_fingerprint;
  end if;

  return query select may_email, crash.times_seen;
end;
$$;

-- The email could not be sent: the next crash of this kind tries again.
create or replace function public.release_crash_email(p_fingerprint text)
returns void
language sql
set search_path = public
as $$
  update public.crash_reports set emailed_at = null where fingerprint = p_fingerprint;
$$;

revoke all on function public.claim_crash_email(text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.claim_crash_email(text, text, text, text, boolean) to service_role;
revoke all on function public.release_crash_email(text) from public, anon, authenticated;
grant execute on function public.release_crash_email(text) to service_role;
