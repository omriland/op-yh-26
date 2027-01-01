-- Rollback checks for the crash emails (migration 20270101090000).
-- Run on a private copy. Everything rolls back at the end.
-- Each check raises an exception when the behaviour is wrong, and prints a notice when it is right.

begin;

delete from public.crash_reports;

create or replace function pg_temp.claim(kind text, signed_in boolean default true) returns boolean
language sql as $$
  select should_email from public.claim_crash_email(kind, 'Error: x', '/shifts', '1', signed_in);
$$;

set local role service_role;

do $$
declare
  emails integer;
begin
  if not pg_temp.claim('a') then raise exception 'check 1: the first crash must email'; end if;
  if pg_temp.claim('a') then raise exception 'check 1: a repeat must not email'; end if;
  if (select times_seen from public.crash_reports where fingerprint = 'a') <> 2 then
    raise exception 'check 1: repeats must be counted';
  end if;
  raise notice 'check 1 ok: one email per kind of crash';

  perform public.release_crash_email('a');
  if not pg_temp.claim('a') then raise exception 'check 2: must email again after a failed send'; end if;
  raise notice 'check 2 ok: a failed email is tried again';

  update public.crash_reports set emailed_at = now() - interval '8 days' where fingerprint = 'a';
  if not pg_temp.claim('a') then raise exception 'check 3: must email again after a week'; end if;
  raise notice 'check 3 ok: a crash that goes on emails again after a week';

  select count(*) filter (where pg_temp.claim('anonymous' || n, false)) into emails
  from generate_series(1, 60) as n;
  if emails <> 5 then raise exception 'check 4: % anonymous emails, expected 5', emails; end if;
  if (select count(*) from public.crash_reports where not signed_in) <> 50 then
    raise exception 'check 4: anonymous kinds must stop at 50 a day';
  end if;
  if not pg_temp.claim('real') then
    raise exception 'check 4: anonymous junk must not block a signed-in crash';
  end if;
  raise notice 'check 4 ok: anonymous reports have their own small limit';

  select count(*) filter (where pg_temp.claim('user' || n)) into emails
  from generate_series(1, 230) as n;
  if emails <> 18 then raise exception 'check 5: % more emails, expected 18 (20 a day)', emails; end if;
  if (select count(*) from public.crash_reports where signed_in) <> 200 then
    raise exception 'check 5: signed-in kinds must stop at 200 a day';
  end if;
  raise notice 'check 5 ok: daily limits';

  update public.crash_reports set last_seen_at = now() - interval '181 days';
  perform pg_temp.claim('new');
  if (select count(*) from public.crash_reports) <> 1 then
    raise exception 'check 6: old rows must be deleted';
  end if;
  raise notice 'check 6 ok: old rows are deleted';
end $$;

reset role;

do $$
declare
  client_role text;
begin
  foreach client_role in array array['anon', 'authenticated'] loop
    if has_table_privilege(client_role, 'public.crash_reports', 'select, insert, update, delete')
      or has_function_privilege(client_role, 'public.claim_crash_email(text, text, text, text, boolean)', 'execute')
      or has_function_privilege(client_role, 'public.release_crash_email(text)', 'execute')
    then
      raise exception 'check 7: % can reach the crash reports', client_role;
    end if;
  end loop;
  raise notice 'check 7 ok: no access from the website or the apps';
end $$;

rollback;
