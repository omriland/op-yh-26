-- Mandatory document signing: PDF documents and typed messages that members sign.
--
-- Adds documents, document_audience and document_signatures, the private
-- buckets 'documents' and 'document-signatures', and the RPCs
-- pending_mandatory_documents, report_document_signatures and
-- report_document_status_summary. Safe to run more than once.
--
-- A signature is lasting proof. Clients cannot change or delete it, and it keeps
-- the signer's name and callsign as they were. A published request is frozen, its
-- content, terms and audience (a change is a new document), a signed document
-- cannot be deleted, and account deletion keeps the record and the drawn image. A "view as" session
-- cannot sign. A PDF cannot be published before its file is uploaded.
--
-- App Review demo accounts get nothing from these tables, buckets and RPCs.

begin;

-- ---------------------------------------------------------------------------
-- What counts as blank in a name, a message and a typed signature: every space
-- JavaScript's trim() removes, and the invisible zero-width characters.
-- ---------------------------------------------------------------------------

create or replace function public.is_document_signing_blank_text(p_text text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select length(btrim(
    coalesce(p_text, ''),
    E' \t\n\r\f\u000B\u00A0\u1680\u180E\u2000\u2001\u2002\u2003\u2004\u2005\u2006'
    '\u2007\u2008\u2009\u200A\u200B\u200C\u200D\u2028\u2029\u202F\u205F\u2060\u3000\uFEFF'
  )) = 0;
$$;

-- The check constraints below run it as the person writing the row.
revoke all on function public.is_document_signing_blank_text(text) from public, anon;
grant execute on function public.is_document_signing_blank_text(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  name text not null
    check (not public.is_document_signing_blank_text(name) and char_length(name) <= 200),
  kind text not null check (kind in ('document', 'message')),
  storage_path text unique,
  body_text text check (char_length(body_text) <= 5000),
  is_mandatory boolean not null default false,
  due_date date,
  audience_kind text not null default 'everyone' check (audience_kind in ('everyone', 'chosen')),
  is_published boolean not null default false,
  -- Set by the server on first publish and never cleared.
  published_at timestamptz,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_content_matches_kind check (
    (
      kind = 'document'
      and storage_path is not null
      and storage_path = id::text || '.pdf'
      and body_text is null
    )
    or (
      kind = 'message'
      and storage_path is null
      and not public.is_document_signing_blank_text(body_text)
    )
  )
);

create table if not exists public.document_audience (
  document_id uuid not null references public.documents (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (document_id, user_id)
);

create index if not exists document_audience_user_idx
  on public.document_audience (user_id);

-- A drawn signature has its own file, named by the signature's id.
create table if not exists public.document_signatures (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  -- Copied from the profile by the server at signing time.
  signer_full_name text not null,
  signer_callsign text not null,
  signature_kind text not null check (signature_kind in ('drawn', 'typed')),
  signature_text text check (char_length(signature_text) <= 200),
  signature_storage_path text,
  signed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_id, user_id),
  constraint document_signatures_content_matches_kind check (
    (
      signature_kind = 'drawn'
      and signature_text is null
      and signature_storage_path is not null
      and signature_storage_path = id::text || '.png'
    )
    or (
      signature_kind = 'typed'
      and signature_storage_path is null
      and not public.is_document_signing_blank_text(signature_text)
    )
  )
);

create index if not exists document_signatures_user_idx
  on public.document_signatures (user_id);

-- ---------------------------------------------------------------------------
-- Triggers: updated_at, locked identity, server signing time
-- ---------------------------------------------------------------------------

create or replace function public.document_signing_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.documents_lock_identity()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id
     or new.kind is distinct from old.kind
     -- The author can only be cleared, and only once that profile is gone.
     or (new.created_by is distinct from old.created_by
       and (new.created_by is not null
         or exists (select 1 from public.profiles p where p.id = old.created_by)))
     or new.created_at is distinct from old.created_at then
    raise exception 'document_identity_locked' using errcode = '42501';
  end if;

  -- Members may already have it open, so what they sign and on what terms must not move.
  if old.published_at is not null
     and (new.name is distinct from old.name
       or new.storage_path is distinct from old.storage_path
       or new.body_text is distinct from old.body_text
       or new.is_mandatory is distinct from old.is_mandatory
       or new.due_date is distinct from old.due_date
       or new.audience_kind is distinct from old.audience_kind) then
    raise exception 'published_document_locked' using errcode = '42501';
  end if;

  return new;
end;
$$;

-- Who is asked is settled at publishing. Security definer, to lock the document
-- row, so a change cannot slip in while it is being published.
create or replace function public.document_audience_lock_published()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Removing a profile cascades here and must not be stopped. Removing a document
  -- does too, and passes below because the document is already gone.
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.profiles p where p.id = old.user_id) then
      return old;
    end if;
  end if;

  if exists (
    select 1
    from (
      select d.published_at
      from public.documents d
      where d.id in (old.document_id, new.document_id)
      for share
    ) parent
    where parent.published_at is not null
  ) then
    raise exception 'published_document_locked' using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

-- Whatever author the client sends is ignored.
create or replace function public.documents_stamp_created_by()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.created_by := auth.uid();
  return new;
end;
$$;

-- Nobody may be asked to sign a PDF that is not there yet.
create or replace function public.documents_require_file_on_first_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.kind <> 'document' or not new.is_published then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.published_at is not null then
      return new;
    end if;
  end if;
  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'documents'
      and o.name = new.storage_path
  ) then
    raise exception 'document_file_missing' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- The audience cannot be added after publishing, so publishing with nobody chosen
-- would ask no one. A document is therefore created as a draft, given its
-- audience, and only then published.
create or replace function public.documents_require_audience_on_first_publish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.audience_kind <> 'chosen' or not new.is_published then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.published_at is not null then
      return new;
    end if;
  end if;
  if not exists (
    select 1
    from public.document_audience a
    where a.document_id = new.id
  ) then
    raise exception 'document_audience_missing' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function public.documents_stamp_published_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    new.published_at := old.published_at;
  else
    new.published_at := null;
  end if;
  if new.is_published then
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end;
$$;

create or replace function public.document_signatures_lock_identity()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.id is distinct from old.id
     or new.document_id is distinct from old.document_id
     or new.user_id is distinct from old.user_id
     or new.signer_full_name is distinct from old.signer_full_name
     or new.signer_callsign is distinct from old.signer_callsign
     or new.signature_kind is distinct from old.signature_kind
     or new.signature_text is distinct from old.signature_text
     or new.signature_storage_path is distinct from old.signature_storage_path
     or new.signed_at is distinct from old.signed_at then
    raise exception 'signature_locked' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- The client's clock and any date it sends are ignored.
create or replace function public.document_signatures_stamp_signed_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.signed_at := now();
  new.updated_at := now();
  return new;
end;
$$;

-- Whatever name the client sends is ignored.
create or replace function public.document_signatures_copy_signer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select p.full_name, p.callsign
  into new.signer_full_name, new.signer_callsign
  from public.profiles p
  where p.id = new.user_id;
  return new;
end;
$$;

revoke all on function public.document_signing_set_updated_at() from public, anon, authenticated;
revoke all on function public.documents_lock_identity() from public, anon, authenticated;
revoke all on function public.document_audience_lock_published()
  from public, anon, authenticated;
revoke all on function public.document_signatures_lock_identity() from public, anon, authenticated;
revoke all on function public.document_signatures_stamp_signed_at() from public, anon, authenticated;
revoke all on function public.documents_stamp_published_at() from public, anon, authenticated;
revoke all on function public.documents_stamp_created_by() from public, anon, authenticated;
revoke all on function public.documents_require_file_on_first_publish()
  from public, anon, authenticated;
revoke all on function public.document_signatures_copy_signer() from public, anon, authenticated;
revoke all on function public.documents_require_audience_on_first_publish()
  from public, anon, authenticated;

drop trigger if exists documents_lock_identity on public.documents;
create trigger documents_lock_identity
  before update on public.documents
  for each row execute function public.documents_lock_identity();

drop trigger if exists document_audience_lock_published on public.document_audience;
create trigger document_audience_lock_published
  before insert or update or delete on public.document_audience
  for each row execute function public.document_audience_lock_published();

drop trigger if exists documents_stamp_created_by on public.documents;
create trigger documents_stamp_created_by
  before insert on public.documents
  for each row execute function public.documents_stamp_created_by();

drop trigger if exists documents_require_file_on_first_publish on public.documents;
create trigger documents_require_file_on_first_publish
  before insert or update on public.documents
  for each row execute function public.documents_require_file_on_first_publish();

drop trigger if exists documents_require_audience_on_first_publish on public.documents;
create trigger documents_require_audience_on_first_publish
  before insert or update on public.documents
  for each row execute function public.documents_require_audience_on_first_publish();

drop trigger if exists documents_set_updated_at on public.documents;
create trigger documents_set_updated_at
  before update on public.documents
  for each row execute function public.document_signing_set_updated_at();

drop trigger if exists documents_stamp_published_at on public.documents;
create trigger documents_stamp_published_at
  before insert or update on public.documents
  for each row execute function public.documents_stamp_published_at();

drop trigger if exists document_signatures_copy_signer on public.document_signatures;
create trigger document_signatures_copy_signer
  before insert on public.document_signatures
  for each row execute function public.document_signatures_copy_signer();

drop trigger if exists document_signatures_stamp_signed_at on public.document_signatures;
create trigger document_signatures_stamp_signed_at
  before insert on public.document_signatures
  for each row execute function public.document_signatures_stamp_signed_at();

drop trigger if exists document_signatures_lock_identity on public.document_signatures;
create trigger document_signatures_lock_identity
  before update on public.document_signatures
  for each row execute function public.document_signatures_lock_identity();

drop trigger if exists document_signatures_set_updated_at on public.document_signatures;
create trigger document_signatures_set_updated_at
  before update on public.document_signatures
  for each row execute function public.document_signing_set_updated_at();

-- ---------------------------------------------------------------------------
-- Audience test for the caller. Security definer, so the policies and RPCs that
-- use it do not depend on the audience table's own policies.
-- ---------------------------------------------------------------------------

create or replace function public.is_document_addressed_to_caller(
  p_document_id uuid,
  p_audience_kind text
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_audience_kind = 'everyone'
    or exists (
      select 1
      from public.document_audience a
      where a.document_id = p_document_id
        and a.user_id = auth.uid()
    );
$$;

revoke all on function public.is_document_addressed_to_caller(uuid, text) from public, anon;
grant execute on function public.is_document_addressed_to_caller(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- A "view as" session carries the member's own uid, so it is told apart by its
-- session id. A token without one counts as "view as", so the check fails closed.
-- ---------------------------------------------------------------------------

create or replace function public.is_document_signing_view_as_caller()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select nullif(auth.jwt() ->> 'session_id', '') is null
    or exists (
      select 1
      from public.impersonation_audit a
      where a.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
    );
$$;

revoke all on function public.is_document_signing_view_as_caller() from public, anon;
grant execute on function public.is_document_signing_view_as_caller() to authenticated;

-- ---------------------------------------------------------------------------
-- Table access
-- ---------------------------------------------------------------------------

alter table public.documents enable row level security;
alter table public.document_audience enable row level security;
alter table public.document_signatures enable row level security;

revoke all on table public.documents, public.document_audience, public.document_signatures
  from public, anon, authenticated;
grant select, insert, update, delete on table public.documents, public.document_audience
  to authenticated;
grant select, insert on table public.document_signatures to authenticated;

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents
  for select to authenticated
  using (
    public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin')
    or (is_published and public.is_document_addressed_to_caller(id, audience_kind))
  );

drop policy if exists documents_admin_insert on public.documents;
create policy documents_admin_insert on public.documents
  for insert to authenticated
  with check (
    public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')
  );

drop policy if exists documents_admin_update on public.documents;
create policy documents_admin_update on public.documents
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
  with check (
    public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')
  );

drop policy if exists documents_admin_delete on public.documents;
create policy documents_admin_delete on public.documents
  for delete to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'));

drop policy if exists document_audience_select on public.document_audience;
create policy document_audience_select on public.document_audience
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin')
  );

drop policy if exists document_audience_admin_insert on public.document_audience;
create policy document_audience_admin_insert on public.document_audience
  for insert to authenticated
  with check (
    public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')
  );

drop policy if exists document_audience_admin_update on public.document_audience;
create policy document_audience_admin_update on public.document_audience
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
  with check (
    public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin')
  );

drop policy if exists document_audience_admin_delete on public.document_audience;
create policy document_audience_admin_delete on public.document_audience
  for delete to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'));

drop policy if exists document_signatures_select on public.document_signatures;
create policy document_signatures_select on public.document_signatures
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'super_admin')
  );

-- A person signs only for themselves, never from a "view as" session, only an
-- item asked of them, in the way its kind asks, and a drawn signature only with
-- their own uploaded file.
drop policy if exists document_signatures_insert_self on public.document_signatures;
create policy document_signatures_insert_self on public.document_signatures
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and not (select public.is_document_signing_view_as_caller())
    and exists (
      select 1
      from public.documents d
      where d.id = document_signatures.document_id
        and d.is_published
        and public.is_document_addressed_to_caller(d.id, d.audience_kind)
        and document_signatures.signature_kind =
          case d.kind when 'document' then 'drawn' else 'typed' end
    )
    and (
      signature_storage_path is null
      or exists (
        select 1
        from storage.objects o
        where o.bucket_id = 'document-signatures'
          and o.name = document_signatures.signature_storage_path
          and o.owner_id = auth.uid()::text
      )
    )
  );

-- ---------------------------------------------------------------------------
-- Pre-launch gate and App Review demo scope
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['documents', 'document_audience', 'document_signatures']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_prelaunch_gate', t);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated '
      || 'using (not (select public.is_prelaunch_blocked_caller())) '
      || 'with check (not (select public.is_prelaunch_blocked_caller()))',
      t || '_prelaunch_gate', t
    );

    execute format('drop policy if exists %I on public.%I', t || '_app_review_demo_scope', t);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated '
      || 'using (not (select public.is_app_review_demo_caller())) '
      || 'with check (not (select public.is_app_review_demo_caller()))',
      t || '_app_review_demo_scope', t
    );
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Private buckets. Files live at <document_id>.pdf and <signature_id>.png.
-- Neither bucket has an update policy, so no file is ever overwritten.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('documents', 'documents', false, 20971520, array['application/pdf']::text[]),
  ('document-signatures', 'document-signatures', false, 1048576, array['image/png']::text[])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists documents_storage_insert on storage.objects;
create policy documents_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'documents'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$'
    and (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
    and not exists (
      select 1
      from public.documents d
      where d.storage_path = objects.name
        and d.published_at is not null
    )
  );

drop policy if exists documents_storage_select on storage.objects;
create policy documents_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'documents'
    and (
      public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'super_admin')
      or exists (
        select 1
        from public.documents d
        where d.storage_path = objects.name
          and d.is_published
          and public.is_document_addressed_to_caller(d.id, d.audience_kind)
      )
    )
  );

-- Cleanup of drafts and failed creates. A published PDF stays.
drop policy if exists documents_storage_delete on storage.objects;
create policy documents_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'documents'
    and (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
    and not exists (
      select 1
      from public.documents d
      where d.storage_path = objects.name
        and d.published_at is not null
    )
  );

drop policy if exists document_signatures_storage_insert on storage.objects;
create policy document_signatures_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'document-signatures'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$'
    and owner_id = auth.uid()::text
  );

drop policy if exists document_signatures_storage_select on storage.objects;
create policy document_signatures_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'document-signatures'
    and (
      owner_id = auth.uid()::text
      or public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'super_admin')
    )
  );

-- Only the person's own upload that no signature uses: a failed signing can
-- clean up, and a signed image can never be deleted.
-- Known gap: a signer who deletes their image from a second connection while
-- their own signature is still being saved leaves a signature with no image.
drop policy if exists document_signatures_storage_delete on storage.objects;
create policy document_signatures_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'document-signatures'
    and owner_id = auth.uid()::text
    and not exists (
      select 1
      from public.document_signatures s
      where s.signature_storage_path = objects.name
    )
  );

drop policy if exists document_signing_storage_demo_scope on storage.objects;
create policy document_signing_storage_demo_scope on storage.objects
  as restrictive for all to authenticated
  using (
    bucket_id not in ('documents', 'document-signatures')
    or not (select public.is_app_review_demo_caller())
  )
  with check (
    bucket_id not in ('documents', 'document-signatures')
    or not (select public.is_app_review_demo_caller())
  );

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- What still blocks the caller, the nearest due date first.
create or replace function public.pending_mandatory_documents()
returns setof public.documents
language sql
stable
security definer
set search_path = public
as $$
  select d.*
  from public.documents d
  where auth.uid() is not null
    and not public.is_prelaunch_blocked_caller()
    and not public.is_app_review_demo_caller()
    and d.is_published
    and d.is_mandatory
    and public.is_document_addressed_to_caller(d.id, d.audience_kind)
    and not exists (
      select 1
      from public.document_signatures s
      where s.document_id = d.id
        and s.user_id = auth.uid()
    )
  order by d.due_date nulls last, d.created_at, d.id;
$$;

-- Who a report counts: every active member asked to sign, and everyone who
-- already signed, also if they have left since. Internal to the two reports.
create or replace function public.document_signer_roster(p_document_id uuid)
returns table (
  user_id uuid,
  signed_at timestamptz,
  signer_full_name text,
  signer_callsign text
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, s.signed_at, s.signer_full_name, s.signer_callsign
  from public.documents d
  cross join public.profiles p
  left join public.document_signatures s on s.document_id = d.id and s.user_id = p.id
  where d.id = p_document_id
    and not p.is_app_review_demo
    and (
      s.id is not null
      or (
        p.active
        and p.deleted_at is null
        and not p.invite_pending
        and (
          d.audience_kind = 'everyone'
          or exists (
            select 1
            from public.document_audience a
            where a.document_id = d.id
              and a.user_id = p.id
          )
        )
      )
    );
$$;

create or replace function public.report_document_signatures(p_document_id uuid)
returns table (
  user_id uuid,
  full_name text,
  callsign text,
  signed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
     or public.is_app_review_demo_caller() then
    raise exception 'אין הרשאה' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    coalesce(roster.signer_full_name, p.full_name),
    coalesce(roster.signer_callsign, p.callsign),
    roster.signed_at
  from public.document_signer_roster(p_document_id) roster
  join public.profiles p on p.id = roster.user_id
  order by 2, p.id;
end;
$$;

-- Overdue: published, unsigned, and the due day has ended in Israel.
create or replace function public.report_document_status_summary()
returns table (
  document_id uuid,
  name text,
  kind text,
  is_mandatory boolean,
  is_published boolean,
  due_date date,
  created_at timestamptz,
  audience_size integer,
  signed_count integer,
  overdue_count integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
     or public.is_app_review_demo_caller() then
    raise exception 'אין הרשאה' using errcode = '42501';
  end if;

  return query
  select
    d.id,
    d.name,
    d.kind,
    d.is_mandatory,
    d.is_published,
    d.due_date,
    d.created_at,
    count(roster.user_id)::integer,
    count(roster.signed_at)::integer,
    count(roster.user_id) filter (
      where roster.signed_at is null
        and d.is_published
        and d.due_date < (now() at time zone 'Asia/Jerusalem')::date
    )::integer
  from public.documents d
  left join lateral public.document_signer_roster(d.id) roster on true
  group by d.id
  order by d.created_at desc, d.id;
end;
$$;

revoke all on function public.document_signer_roster(uuid) from public, anon, authenticated;
revoke all on function public.pending_mandatory_documents() from public, anon;
grant execute on function public.pending_mandatory_documents() to authenticated;
revoke all on function public.report_document_signatures(uuid) from public, anon;
grant execute on function public.report_document_signatures(uuid) to authenticated;
revoke all on function public.report_document_status_summary() from public, anon;
grant execute on function public.report_document_status_summary() to authenticated;

commit;
