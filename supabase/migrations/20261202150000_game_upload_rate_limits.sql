-- Per-developer upload throttling. The ledger is private and writable only through a service-role RPC.
create table public.game_upload_rate_events (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index game_upload_rate_events_owner_created_idx
  on public.game_upload_rate_events(owner_id, created_at desc);

alter table public.game_upload_rate_events enable row level security;
revoke all on public.game_upload_rate_events from public, anon, authenticated;

create or replace function public.consume_game_upload_quota(p_owner_id uuid)
returns table (allowed boolean, reason text, retry_after_seconds integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent_count integer;
  v_pending_count integer;
  v_oldest_event timestamptz;
begin
  if p_owner_id is null then
    raise exception 'upload_owner_required' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('game-upload-quota:' || p_owner_id::text, 0));

  delete from public.game_upload_rate_events
  where owner_id = p_owner_id and created_at < now() - interval '24 hours';

  select count(*), min(created_at)
    into v_recent_count, v_oldest_event
  from public.game_upload_rate_events
  where owner_id = p_owner_id and created_at > now() - interval '1 hour';

  if v_recent_count >= 10 then
    return query select false, 'hourly_upload_limit'::text,
      greatest(1, ceil(extract(epoch from (v_oldest_event + interval '1 hour' - now())))::integer);
    return;
  end if;

  select count(*) into v_pending_count
  from public.game_versions gv
  join public.games g on g.id = gv.game_id
  where g.owner_id = p_owner_id
    and gv.status = 'upload_pending'
    and gv.upload_expires_at > now();

  if v_pending_count >= 5 then
    return query select false, 'pending_upload_limit'::text, 900;
    return;
  end if;

  insert into public.game_upload_rate_events(owner_id) values (p_owner_id);
  return query select true, null::text, 0;
end;
$$;

revoke all on function public.consume_game_upload_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_game_upload_quota(uuid) to service_role;
