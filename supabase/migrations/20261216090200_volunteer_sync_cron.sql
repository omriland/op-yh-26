-- Volunteer sync: call the volunteer-sync edge function every 5 minutes.
--
-- The cron authenticates with a database-held secret that both sides read, not with the
-- Vault copy of the service_role key. That copy drifts from the function's runtime key
-- whenever the key is rotated, and every run would then answer 401 (see
-- 20260908040000_partner_webhook_cron_auth.sql).

create extension if not exists pg_net;

create table if not exists public.volunteer_sync_cron_auth (
  id boolean primary key default true,
  secret text not null,
  created_at timestamptz not null default now(),
  constraint volunteer_sync_cron_auth_single_row check (id)
);

comment on table public.volunteer_sync_cron_auth is
  'Single-row shared secret the cron presents to the volunteer-sync function. Service-role only; never reaches a client.';

alter table public.volunteer_sync_cron_auth enable row level security;
revoke all on public.volunteer_sync_cron_auth from public, anon, authenticated;

insert into public.volunteer_sync_cron_auth (id, secret)
values (true, encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (id) do nothing;

create or replace function public.invoke_volunteer_sync()
returns bigint
language plpgsql
security definer
set search_path = public, net, vault
as $$
declare
  cron_secret text;
  gateway_key text;
  request_id bigint;
begin
  select cron_auth.secret
    into cron_secret
  from public.volunteer_sync_cron_auth as cron_auth
  where cron_auth.id
  limit 1;

  if cron_secret is null or btrim(cron_secret) = '' then
    raise warning 'invoke_volunteer_sync: missing volunteer_sync_cron_auth secret';
    return null;
  end if;

  -- Sent as apikey so the request reaches the function the same way as the other crons.
  -- Authorization is what volunteer-sync actually checks.
  select btrim(ds.decrypted_secret)
    into gateway_key
  from vault.decrypted_secrets as ds
  where ds.name = 'yahpaz_service_role_key'
  limit 1;

  select net.http_post(
    url := 'https://rtvizpsfvtjowbimugns.supabase.co/functions/v1/volunteer-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || cron_secret,
      'apikey', coalesce(gateway_key, '')
    ),
    body := '{"action":"run"}'::jsonb,
    timeout_milliseconds := 50000
  )
  into request_id;

  return request_id;
end;
$$;

revoke all on function public.invoke_volunteer_sync() from public, anon, authenticated;
grant execute on function public.invoke_volunteer_sync() to postgres;

do $$
begin
  perform cron.unschedule('volunteer-sync');
exception
  when others then null;
end;
$$;

select cron.schedule(
  'volunteer-sync',
  '*/5 * * * *',
  $cmd$select public.invoke_volunteer_sync()$cmd$
);
