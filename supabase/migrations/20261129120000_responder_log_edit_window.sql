-- A volunteer may edit their own finished report for 12 hours after the
-- first time it became done. The time is stored once and never moved.
-- Reports that were already done stay locked: nothing backfills the column.
-- A cancelled event does not get this window. An open draft is unchanged.

alter table public.event_responders
  add column if not exists finalized_at timestamptz;

create or replace function public.event_responders_stamp_finalized_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    new.finalized_at := old.finalized_at;
  else
    new.finalized_at := null;
  end if;

  if new.status = 'done'
    and new.finalized_at is null
    and (tg_op = 'INSERT' or old.status is distinct from 'done')
  then
    new.finalized_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists event_responders_stamp_finalized_at on public.event_responders;

create trigger event_responders_stamp_finalized_at
  before insert or update on public.event_responders
  for each row
  execute function public.event_responders_stamp_finalized_at();

-- Reads events as security definer so the update policy does not recurse
-- through events_select, same as event_is_open_for_responder_edit.
create or replace function public.responder_log_edit_open(
  p_event_id uuid,
  p_status public.participation_status,
  p_finalized_at timestamptz
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select
        case
          when e.is_cancelled then
            p_status is distinct from 'done'
            and e.status is distinct from 'done'
          when p_status is distinct from 'done' then
            e.status is distinct from 'done'
          else
            p_finalized_at is not null
            and p_finalized_at > now() - interval '12 hours'
        end
      from public.events e
      where e.id = p_event_id
    ),
    false
  );
$$;

revoke all on function public.responder_log_edit_open(uuid, public.participation_status, timestamptz) from public;
grant execute on function public.responder_log_edit_open(uuid, public.participation_status, timestamptz) to authenticated;

drop policy if exists event_responders_self_update on public.event_responders;

create policy event_responders_self_update on public.event_responders
  for update to authenticated
  using (
    responder_id = auth.uid()
    and public.responder_log_edit_open(event_id, status, finalized_at)
  )
  with check (
    responder_id = auth.uid()
  );

drop policy if exists treated_plates_responder_write on public.event_treated_plates;

create policy treated_plates_responder_write on public.event_treated_plates
  for all to authenticated
  using (
    event_responder_id is not null
    and exists (
      select 1
      from public.event_responders er
      where er.id = event_treated_plates.event_responder_id
        and er.responder_id = auth.uid()
        and public.responder_log_edit_open(er.event_id, er.status, er.finalized_at)
    )
  )
  with check (
    event_responder_id is not null
    and exists (
      select 1
      from public.event_responders er
      where er.id = event_treated_plates.event_responder_id
        and er.responder_id = auth.uid()
        and public.responder_log_edit_open(er.event_id, er.status, er.finalized_at)
    )
  );
