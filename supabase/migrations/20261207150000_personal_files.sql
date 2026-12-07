-- Personal file for each volunteer: private notes with labels.
-- Only people listed in personal_file_managers can read or write them. The list
-- is edited by hand in SQL. Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Who may manage personal files
-- ---------------------------------------------------------------------------

create table if not exists public.personal_file_managers (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  added_at timestamptz not null default now(),
  note text
);

alter table public.personal_file_managers enable row level security;
revoke all on public.personal_file_managers from public, anon, authenticated;

create or replace function public.can_manage_personal_files()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.personal_file_managers m where m.user_id = auth.uid()
  );
$$;

revoke all on function public.can_manage_personal_files() from public, anon;
grant execute on function public.can_manage_personal_files() to authenticated;

-- ---------------------------------------------------------------------------
-- Labels
-- ---------------------------------------------------------------------------

create table if not exists public.personal_file_labels (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name_he text not null,
  sort_order int not null,
  active boolean not null default true
);

alter table public.personal_file_labels enable row level security;
revoke all on public.personal_file_labels from public, anon, authenticated;
grant select on public.personal_file_labels to authenticated;

drop policy if exists personal_file_labels_select on public.personal_file_labels;
create policy personal_file_labels_select on public.personal_file_labels
  for select to authenticated
  using ((select public.can_manage_personal_files()));

insert into public.personal_file_labels (key, name_he, sort_order)
values
  ('safety', 'בטיחות', 10),
  ('discipline', 'משמעת', 20),
  ('controlled_traffic', 'שמירה על תנועה נשלטת', 30),
  ('harm_to_others', 'נזק לאחרים', 40)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Notes
-- ---------------------------------------------------------------------------

create table if not exists public.personal_file_notes (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz
);

create index if not exists personal_file_notes_subject_created_idx
  on public.personal_file_notes (subject_id, created_at desc);

alter table public.personal_file_notes enable row level security;
revoke all on public.personal_file_notes from public, anon, authenticated;
grant select, delete on public.personal_file_notes to authenticated;

drop policy if exists personal_file_notes_select on public.personal_file_notes;
create policy personal_file_notes_select on public.personal_file_notes
  for select to authenticated
  using ((select public.can_manage_personal_files()));

drop policy if exists personal_file_notes_delete on public.personal_file_notes;
create policy personal_file_notes_delete on public.personal_file_notes
  for delete to authenticated
  using ((select public.can_manage_personal_files()));

create table if not exists public.personal_file_note_labels (
  note_id uuid not null references public.personal_file_notes(id) on delete cascade,
  label_id uuid not null references public.personal_file_labels(id) on delete restrict,
  primary key (note_id, label_id)
);

alter table public.personal_file_note_labels enable row level security;
revoke all on public.personal_file_note_labels from public, anon, authenticated;
grant select on public.personal_file_note_labels to authenticated;

drop policy if exists personal_file_note_labels_select on public.personal_file_note_labels;
create policy personal_file_note_labels_select on public.personal_file_note_labels
  for select to authenticated
  using ((select public.can_manage_personal_files()));

-- ---------------------------------------------------------------------------
-- Pre-launch gate (same policy 20261029180000 adds to every RLS table)
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'personal_file_managers', 'personal_file_labels',
    'personal_file_notes', 'personal_file_note_labels'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_prelaunch_gate', t);
    execute format(
      'create policy %I on public.%I as restrictive for all to authenticated '
      || 'using (not (select public.is_prelaunch_blocked_caller())) '
      || 'with check (not (select public.is_prelaunch_blocked_caller()))',
      t || '_prelaunch_gate', t
    );
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create or replace function public.list_personal_file_notes(p_subject_id uuid)
returns table (
  id uuid,
  body text,
  created_at timestamptz,
  created_by uuid,
  author_name text,
  updated_at timestamptz,
  updated_by uuid,
  editor_name text,
  label_ids uuid[]
)
language sql
stable
security definer
set search_path = public
as $$
  select
    n.id,
    n.body,
    n.created_at,
    n.created_by,
    author.full_name,
    n.updated_at,
    n.updated_by,
    editor.full_name,
    coalesce(
      (select array_agg(nl.label_id order by l.sort_order)
       from public.personal_file_note_labels nl
       join public.personal_file_labels l on l.id = nl.label_id
       where nl.note_id = n.id),
      '{}'::uuid[]
    )
  from public.personal_file_notes n
  left join public.profiles author on author.id = n.created_by
  left join public.profiles editor on editor.id = n.updated_by
  where public.can_manage_personal_files()
    and not public.is_prelaunch_blocked_caller()
    and n.subject_id = p_subject_id
  order by n.created_at desc;
$$;

create or replace function public.save_personal_file_note(
  p_note_id uuid,
  p_subject_id uuid,
  p_body text,
  p_label_ids uuid[]
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note_id uuid;
  v_label_ids uuid[] := coalesce(p_label_ids, '{}'::uuid[]);
begin
  if auth.uid() is null
     or not public.can_manage_personal_files()
     or public.is_prelaunch_blocked_caller() then
    raise exception 'אין הרשאה' using errcode = '42501';
  end if;

  if p_body is null or char_length(btrim(p_body)) not between 1 and 5000 then
    raise exception 'גוף ההערה ריק או ארוך מדי' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(v_label_ids) as wanted(label_id)
    where not exists (
      select 1 from public.personal_file_labels l
      where l.id = wanted.label_id and l.active
    )
  ) then
    raise exception 'תווית לא מוכרת או לא פעילה' using errcode = '22023';
  end if;

  if p_note_id is null then
    insert into public.personal_file_notes (subject_id, body, created_by)
    values (p_subject_id, p_body, auth.uid())
    returning id into v_note_id;
  else
    update public.personal_file_notes
    set body = p_body,
        updated_by = auth.uid(),
        updated_at = now()
    where id = p_note_id
    returning id into v_note_id;

    if v_note_id is null then
      raise exception 'ההערה לא נמצאה' using errcode = 'P0002';
    end if;

    delete from public.personal_file_note_labels where note_id = v_note_id;
  end if;

  insert into public.personal_file_note_labels (note_id, label_id)
  select v_note_id, distinct_label.label_id
  from (select distinct unnest(v_label_ids) as label_id) as distinct_label;

  return v_note_id;
end;
$$;

revoke all on function public.list_personal_file_notes(uuid) from public, anon;
grant execute on function public.list_personal_file_notes(uuid) to authenticated;
revoke all on function public.save_personal_file_note(uuid, uuid, text, uuid[]) from public, anon;
grant execute on function public.save_personal_file_note(uuid, uuid, text, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------

comment on table public.personal_file_managers is
  'People allowed to read and write personal files. No client role can read or edit it; changed by hand in SQL.';
comment on table public.personal_file_labels is
  'Labels for personal file notes. Readable only by people in personal_file_managers.';
comment on table public.personal_file_notes is
  'Private notes about a volunteer. Readable and deletable only by people in personal_file_managers; written through save_personal_file_note.';
comment on table public.personal_file_note_labels is
  'Links a personal file note to its labels. Readable only by people in personal_file_managers.';
