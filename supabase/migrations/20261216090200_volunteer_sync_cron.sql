-- Volunteer sync: call the volunteer-sync edge function every 5 minutes.

create extension if not exists pg_net;

create or replace function public.invoke_volunteer_sync()
returns bigint
language plpgsql
security definer
set search_path = public, net, vault
as $$
declare
  secret text;
  request_id bigint;
begin
  select ds.decrypted_secret
    into secret
  from vault.decrypted_secrets as ds
  where ds.name = 'yahpaz_service_role_key'
  limit 1;

  if secret is null or btrim(secret) = '' then
    raise warning 'invoke_volunteer_sync: missing vault secret yahpaz_service_role_key';
    return null;
  end if;

  select net.http_post(
    url := 'https://rtvizpsfvtjowbimugns.supabase.co/functions/v1/volunteer-sync',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || secret,
      'apikey', secret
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
