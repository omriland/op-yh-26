-- העשרות with images: up to 5 JPEG images per enrichment, text optional when
-- there is at least one image.
--
-- Adds event_enrichment_images, its private bucket and policies,
-- add_event_enrichment (saves the text and the uploaded images together), and
-- re-creates list_event_enrichments with image_paths.
--
-- Re-runnable: the Deploy Edge Functions workflow applies this file on every run,
-- in its own step after every other replay. 20261127122000 is no longer replayed
-- (its list_event_enrichments would fail on the changed return type), so its
-- header comment about being applied on every run is out of date.
--
-- Sent enrichments are never edited or deleted: clients get no write access to the
-- image table, and the bucket only lets a person delete their own upload that no
-- image row uses yet (cleanup after a failed send).

begin;

-- ---------------------------------------------------------------------------
-- Image rows. Position 0..4 and one row per position make the cap of 5.
-- ---------------------------------------------------------------------------

create table if not exists public.event_enrichment_images (
  id uuid primary key default gen_random_uuid(),
  enrichment_id uuid not null references public.event_enrichments (id) on delete cascade,
  storage_path text not null unique,
  mime_type text not null check (mime_type = 'image/jpeg'),
  byte_size integer not null check (byte_size between 1 and 1572864),
  position smallint not null check (position between 0 and 4),
  created_at timestamptz not null default now(),
  unique (enrichment_id, position)
);

alter table public.event_enrichment_images enable row level security;

revoke all on table public.event_enrichment_images from public, anon, authenticated;
grant select on table public.event_enrichment_images to authenticated;

-- Same audience as the text. The demo scope comes through the parent's
-- restrictive policy on event_enrichments.
drop policy if exists event_enrichment_images_select on public.event_enrichment_images;
create policy event_enrichment_images_select on public.event_enrichment_images
  for select to authenticated
  using (
    exists (
      select 1
      from public.event_enrichments en
      where en.id = event_enrichment_images.enrichment_id
        and public.can_see_event_enrichments(en.event_id)
    )
  );

-- ---------------------------------------------------------------------------
-- Private bucket: JPEG only, 1.5 MB. Files live at <event_id>/<uuid>.jpg.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-enrichment-images', 'event-enrichment-images', false, 1572864, array['image/jpeg']::text[])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists event_enrichment_images_storage_insert on storage.objects;
create policy event_enrichment_images_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-enrichment-images'
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and public.can_see_event_enrichments(public.event_media_path_event_id(name))
  );

drop policy if exists event_enrichment_images_storage_select on storage.objects;
create policy event_enrichment_images_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'event-enrichment-images'
    and public.can_see_event_enrichments(public.event_media_path_event_id(name))
  );

-- Only the person's own upload that no image row uses yet: a failed send can
-- clean up, and a sent image can never be deleted.
drop policy if exists event_enrichment_images_storage_delete on storage.objects;
create policy event_enrichment_images_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'event-enrichment-images'
    and owner_id = auth.uid()::text
    and not exists (
      select 1
      from public.event_enrichment_images i
      where i.storage_path = objects.name
    )
  );

-- Demo accounts see demo events' files only, real accounts real ones only.
-- Restrictive for all buckets, so every other bucket passes untouched. A
-- separate policy keeps storage_app_review_demo_scope as it is.
drop policy if exists event_enrichment_images_storage_demo_scope on storage.objects;
create policy event_enrichment_images_storage_demo_scope on storage.objects
  as restrictive for all to authenticated
  using (
    bucket_id <> 'event-enrichment-images'
    or coalesce(
      public.event_media_path_event_id(name) = any ((select public.app_review_demo_event_ids())::uuid[]),
      false
    ) = (select public.is_app_review_demo_caller())
  )
  with check (
    bucket_id <> 'event-enrichment-images'
    or coalesce(
      public.event_media_path_event_id(name) = any ((select public.app_review_demo_event_ids())::uuid[]),
      false
    ) = (select public.is_app_review_demo_caller())
  );

-- ---------------------------------------------------------------------------
-- Body rule: text, or at least one image. Checked at commit, because the image
-- rows are inserted after the enrichment row. It holds on every path, including
-- the direct text insert.
-- ---------------------------------------------------------------------------

alter table public.event_enrichments
  drop constraint if exists event_enrichments_body_not_blank;

create or replace function public.check_event_enrichment_has_content()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if length(btrim(new.body, E' \t\r\n')) > 0 then
    return null;
  end if;
  if not exists (
    select 1
    from public.event_enrichment_images i
    where i.enrichment_id = new.id
  ) then
    raise exception 'enrichment_empty' using errcode = '22023';
  end if;
  return null;
end;
$$;

drop trigger if exists event_enrichments_has_content on public.event_enrichments;
create constraint trigger event_enrichments_has_content
  after insert on public.event_enrichments
  deferrable initially deferred
  for each row
  execute function public.check_event_enrichment_has_content();

-- ---------------------------------------------------------------------------
-- Saving text and images together, after the files are uploaded.
-- ---------------------------------------------------------------------------

create or replace function public.add_event_enrichment(
  p_event_id uuid,
  p_body text,
  p_image_paths text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  image_count integer := coalesce(array_length(p_image_paths, 1), 0);
  usable_count integer;
  new_enrichment_id uuid;
begin
  if auth.uid() is null or not public.can_see_event_enrichments(p_event_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(p_event_id = any (public.app_review_demo_event_ids()), false)
     is distinct from public.is_app_review_demo_caller() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if image_count > 5 then
    raise exception 'too_many_images' using errcode = '22023';
  end if;
  if (select count(distinct path) from unnest(p_image_paths) as path) < image_count then
    raise exception 'duplicate_image' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_body, ''), E' \t\r\n')) = 0 and image_count = 0 then
    raise exception 'enrichment_empty' using errcode = '22023';
  end if;

  select count(*) into usable_count
  from storage.objects o
  where o.bucket_id = 'event-enrichment-images'
    and o.name = any (p_image_paths)
    and o.owner_id = auth.uid()::text
    and public.event_media_path_event_id(o.name) = p_event_id
    and o.name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
    and o.metadata ->> 'mimetype' = 'image/jpeg'
    and (o.metadata ->> 'size')::integer between 1 and 1572864
    and not exists (
      select 1
      from public.event_enrichment_images i
      where i.storage_path = o.name
    );
  if usable_count <> image_count then
    raise exception 'image_not_found' using errcode = '22023';
  end if;

  insert into public.event_enrichments (event_id, author_id, body)
  values (p_event_id, auth.uid(), coalesce(p_body, ''))
  returning id into new_enrichment_id;

  insert into public.event_enrichment_images (enrichment_id, storage_path, mime_type, byte_size, position)
  select
    new_enrichment_id,
    o.name,
    o.metadata ->> 'mimetype',
    (o.metadata ->> 'size')::integer,
    (chosen.ordinal - 1)::smallint
  from unnest(p_image_paths) with ordinality as chosen(path, ordinal)
  join storage.objects o
    on o.bucket_id = 'event-enrichment-images'
   and o.name = chosen.path;

  return new_enrichment_id;
end;
$$;

revoke all on function public.add_event_enrichment(uuid, text, text[]) from public, anon;
grant execute on function public.add_event_enrichment(uuid, text, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Reading with author names and image paths (the return type changes, so the
-- old function is dropped first).
-- ---------------------------------------------------------------------------

drop function if exists public.list_event_enrichments(uuid);

create function public.list_event_enrichments(p_event_id uuid)
returns table (
  id uuid,
  event_id uuid,
  author_id uuid,
  author_name text,
  author_callsign text,
  body text,
  is_gold boolean,
  created_at timestamptz,
  image_paths text[]
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.can_see_event_enrichments(p_event_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if coalesce(p_event_id = any (public.app_review_demo_event_ids()), false)
     is distinct from public.is_app_review_demo_caller() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  return query
  select
    en.id,
    en.event_id,
    en.author_id,
    case when p.deleted_at is null then p.full_name end,
    case when p.deleted_at is null then p.callsign end,
    en.body,
    en.is_gold,
    en.created_at,
    coalesce(
      (
        select array_agg(i.storage_path order by i.position)
        from public.event_enrichment_images i
        where i.enrichment_id = en.id
      ),
      '{}'::text[]
    )
  from public.event_enrichments en
  left join public.profiles p on p.id = en.author_id
  where en.event_id = p_event_id
  order by en.created_at, en.id;
end;
$$;

revoke all on function public.list_event_enrichments(uuid) from public, anon;
grant execute on function public.list_event_enrichments(uuid) to authenticated;

commit;
