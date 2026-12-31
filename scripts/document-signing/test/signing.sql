-- Document signing (supabase/migrations/20261230120000_document_signing.sql).
-- Plain SQL, no pgTAP. Runs on a LOCAL database only:
--   scripts/app-review-demo/test/run-local-db.sh scripts/document-signing/test/signing.sql
-- One transaction, rolled back at the end. Prints "ok N - ..." per check and
-- fails with a non-zero exit if any check fails.

\set QUIET on
\o /dev/null
set client_min_messages = notice;

-- The deploy workflow re-applies the migration on every push.
\ir ../../../supabase/migrations/20261230120000_document_signing.sql

begin;

create function pg_temp.ok(p_ok boolean, p_label text) returns void language plpgsql as $$
declare
  n int := coalesce(nullif(current_setting('test.n', true), ''), '0')::int + 1;
begin
  perform set_config('test.n', n::text, false);
  if p_ok is true then
    raise notice 'ok % - %', n, p_label;
  else
    perform set_config('test.failed',
      (coalesce(nullif(current_setting('test.failed', true), ''), '0')::int + 1)::text, false);
    raise warning 'not ok % - %', n, p_label;
  end if;
end
$$;

-- Passes when p_sql raises the error code p_state.
create function pg_temp.throws(p_sql text, p_state text, p_label text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    perform pg_temp.ok(sqlstate = p_state,
      case when sqlstate = p_state
        then p_label else format('%s (got %s: %s)', p_label, sqlstate, sqlerrm) end);
    return;
  end;
  perform pg_temp.ok(false, p_label || ' (no error raised)');
end
$$;

create function pg_temp.act_as(p_user uuid, p_session uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated', 'session_id', p_session)::text, true);
$$;

-- ---------------------------------------------------------------------------
-- Fixtures, written as postgres: M member · A admin · N member not chosen
-- ---------------------------------------------------------------------------

insert into auth.users (id, email, raw_user_meta_data) values
  ('d0000000-0000-4000-8000-000000000001', 'm@sign.local', '{"full_name":"מתנדב חותם","callsign":"S-M"}'),
  ('d0000000-0000-4000-8000-000000000002', 'a@sign.local', '{"full_name":"מנהל","callsign":"S-A"}'),
  ('d0000000-0000-4000-8000-000000000003', 'n@sign.local', '{"full_name":"לא נבחר","callsign":"S-N"}');
insert into public.user_roles (user_id, role) values
  ('d0000000-0000-4000-8000-000000000001', 'responder'),
  ('d0000000-0000-4000-8000-000000000002', 'admin'),
  ('d0000000-0000-4000-8000-000000000003', 'responder');
insert into public.impersonation_audit (actor_user_id, target_user_id, action, session_id) values
  ('d0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'started',
   '5e000000-0000-4000-8000-00000000000f');

-- ---------------------------------------------------------------------------
-- The PDF must be there before publishing, and stays as it was afterwards
-- ---------------------------------------------------------------------------

set local role authenticated;
select pg_temp.act_as('d0000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-000000000002');

insert into public.documents (id, name, kind, storage_path, created_by) values
  ('dd000000-0000-4000-8000-000000000001', 'נוהל', 'document',
   'dd000000-0000-4000-8000-000000000001.pdf', 'd0000000-0000-4000-8000-000000000001');
select pg_temp.ok(created_by = 'd0000000-0000-4000-8000-000000000002', 'the author is the caller')
from public.documents where id = 'dd000000-0000-4000-8000-000000000001';
select pg_temp.throws(
  $$update public.documents set created_by = null where id = 'dd000000-0000-4000-8000-000000000001'$$,
  '42501', 'the author cannot be changed');
select pg_temp.throws(
  $$insert into public.documents (name, kind, storage_path) values ('x', 'document', 'other.pdf')$$,
  '23514', 'the file name must be the document id');
select pg_temp.throws(
  $$update public.documents set is_published = true where id = 'dd000000-0000-4000-8000-000000000001'$$,
  '23514', 'a PDF with no file cannot be published');

insert into storage.objects (bucket_id, name) values
  ('documents', 'dd000000-0000-4000-8000-000000000001.pdf');
update public.documents set is_published = true where id = 'dd000000-0000-4000-8000-000000000001';
select pg_temp.ok(published_at is not null, 'a PDF with its file is published')
from public.documents where id = 'dd000000-0000-4000-8000-000000000001';
select pg_temp.throws(
  $$insert into storage.objects (bucket_id, name)
    values ('documents', 'dd000000-0000-4000-8000-000000000001.pdf')$$,
  '42501', 'no file can be uploaded under a published name');

-- ---------------------------------------------------------------------------
-- Signing a message
-- ---------------------------------------------------------------------------

insert into public.documents (id, name, kind, body_text, is_published) values
  ('dd000000-0000-4000-8000-000000000002', 'הודעה', 'message', 'טקסט', true);

select pg_temp.act_as('d0000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-00000000000f');
select pg_temp.throws(
  $$insert into public.document_signatures (document_id, user_id, signature_kind, signature_text)
    values ('dd000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'typed', 'שם')$$,
  '42501', 'a view-as session cannot sign');

select pg_temp.act_as('d0000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-000000000001');
select pg_temp.throws(
  $$insert into public.document_signatures (document_id, user_id, signature_kind, signature_text)
    values ('dd000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'typed',
      E' \u00A0\u2003\u3000\uFEFF\t')$$,
  '23514', 'a signature of invisible spaces is refused');
insert into public.document_signatures (document_id, user_id, signature_kind, signature_text)
values ('dd000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'typed',
  'מתנדב חותם');
select pg_temp.ok(count(*) = 1, 'a member signs a message') from public.document_signatures;

-- ---------------------------------------------------------------------------
-- A chosen audience: set before publishing, frozen after, and only it signs
-- ---------------------------------------------------------------------------

select pg_temp.act_as('d0000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-000000000002');
insert into public.documents (id, name, kind, body_text, audience_kind) values
  ('dd000000-0000-4000-8000-000000000003', 'לנבחרים', 'message', 'טקסט', 'chosen');
select pg_temp.throws(
  $$update public.documents set is_published = true where id = 'dd000000-0000-4000-8000-000000000003'$$,
  '23514', 'a chosen document with no audience cannot be published');
insert into public.document_audience (document_id, user_id) values
  ('dd000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000001');
update public.documents set is_published = true where id = 'dd000000-0000-4000-8000-000000000003';
select pg_temp.ok(published_at is not null, 'a chosen document with an audience is published')
from public.documents where id = 'dd000000-0000-4000-8000-000000000003';
select pg_temp.throws(
  $$insert into public.document_audience (document_id, user_id)
    values ('dd000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000003')$$,
  '42501', 'nobody is added after publishing');
select pg_temp.throws(
  $$delete from public.document_audience
    where document_id = 'dd000000-0000-4000-8000-000000000003'$$,
  '42501', 'nobody is removed after publishing');

select pg_temp.act_as('d0000000-0000-4000-8000-000000000003', '5e000000-0000-4000-8000-000000000003');
select pg_temp.ok(count(*) = 0, 'a member who was not chosen does not see it')
from public.documents where id = 'dd000000-0000-4000-8000-000000000003';
select pg_temp.throws(
  $$insert into public.document_signatures (document_id, user_id, signature_kind, signature_text)
    values ('dd000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000003', 'typed', 'שם')$$,
  '42501', 'a member who was not chosen cannot sign');

select pg_temp.act_as('d0000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-000000000001');
select pg_temp.throws(
  $$insert into public.document_signatures (document_id, user_id, signature_kind, signature_text)
    values ('dd000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000001', 'typed',
      E'\u200B\u200C\u200D\u2060\u180E')$$,
  '23514', 'a signature of zero-width characters is refused');
insert into public.document_signatures (document_id, user_id, signature_kind, signature_text)
values ('dd000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000001', 'typed',
  'מתנדב חותם');
select pg_temp.ok(count(*) = 1, 'a chosen member signs')
from public.document_signatures where document_id = 'dd000000-0000-4000-8000-000000000003';

select pg_temp.act_as('d0000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-000000000002');
select pg_temp.throws(
  $$insert into public.documents (name, kind, body_text) values (E'\u00A0\u3000', 'message', 'טקסט')$$,
  '23514', 'a name of invisible characters is refused');
select pg_temp.throws(
  $$insert into public.documents (name, kind, body_text) values ('x', 'message', E'\u00A0\u200B')$$,
  '23514', 'a message of invisible characters is refused');

-- ---------------------------------------------------------------------------
-- What blocks a member, and a drawn signature with its uploaded image
-- ---------------------------------------------------------------------------

insert into public.documents (id, name, kind, storage_path, is_mandatory) values
  ('dd000000-0000-4000-8000-000000000004', 'חובה לחתימה', 'document',
   'dd000000-0000-4000-8000-000000000004.pdf', true);
insert into storage.objects (bucket_id, name) values
  ('documents', 'dd000000-0000-4000-8000-000000000004.pdf');
update public.documents set is_published = true where id = 'dd000000-0000-4000-8000-000000000004';

select pg_temp.act_as('d0000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-000000000001');
select pg_temp.ok(
  array_agg(id) = array['dd000000-0000-4000-8000-000000000004'::uuid],
  'an unsigned mandatory item blocks the member')
from public.pending_mandatory_documents();
select pg_temp.throws(
  $$insert into public.document_signatures
      (id, document_id, user_id, signature_kind, signature_storage_path)
    values ('51000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-000000000004',
      'd0000000-0000-4000-8000-000000000001', 'drawn',
      '51000000-0000-4000-8000-000000000001.png')$$,
  '42501', 'a drawn signature with no uploaded image is refused');
select pg_temp.throws(
  $$insert into storage.objects (bucket_id, name, owner_id)
    values ('document-signatures', '51000000-0000-4000-8000-000000000001.png',
      'd0000000-0000-4000-8000-000000000003')$$,
  '42501', 'an image cannot be uploaded in another person''s name');
insert into storage.objects (bucket_id, name, owner_id) values
  ('document-signatures', '51000000-0000-4000-8000-000000000001.png',
   'd0000000-0000-4000-8000-000000000001');
insert into public.document_signatures
  (id, document_id, user_id, signature_kind, signature_storage_path)
values ('51000000-0000-4000-8000-000000000001', 'dd000000-0000-4000-8000-000000000004',
  'd0000000-0000-4000-8000-000000000001', 'drawn', '51000000-0000-4000-8000-000000000001.png');
select pg_temp.ok(count(*) = 1, 'a member signs a PDF by drawing')
from public.document_signatures where document_id = 'dd000000-0000-4000-8000-000000000004';
select pg_temp.ok(count(*) = 0, 'nothing blocks the member after signing')
from public.pending_mandatory_documents();

reset role;
select set_config('request.jwt.claims', '', true);
delete from public.impersonation_audit;
delete from public.profiles where id = 'd0000000-0000-4000-8000-000000000002';
select pg_temp.ok(created_by is null, 'removing the author profile clears the author')
from public.documents where id = 'dd000000-0000-4000-8000-000000000001';

do $$
begin
  if coalesce(nullif(current_setting('test.failed', true), ''), '0')::int > 0 then
    raise exception '% of % checks failed', current_setting('test.failed'), current_setting('test.n');
  end if;
  raise notice 'all % checks passed', current_setting('test.n');
end
$$;

rollback;
