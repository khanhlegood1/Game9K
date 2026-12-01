-- Persist worker heartbeats and expose bounded aggregate operations metrics.
create table if not exists public.zip_worker_heartbeats (
  worker_id text primary key
    check (worker_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  last_seen_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and pg_column_size(metadata) <= 4096),
  created_at timestamptz not null default now()
);

alter table public.zip_worker_heartbeats enable row level security;
revoke all on public.zip_worker_heartbeats from public, anon, authenticated, service_role;

create or replace function public.record_zip_worker_heartbeat(
  p_worker_id text,
  p_metadata jsonb default '{}'::jsonb
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seen_at timestamptz := now();
begin
  if p_worker_id is null
    or p_worker_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or p_metadata is null
    or jsonb_typeof(p_metadata) <> 'object'
    or pg_column_size(p_metadata) > 4096 then
    raise exception 'invalid_worker_heartbeat' using errcode = '22023';
  end if;

  insert into public.zip_worker_heartbeats(worker_id,last_seen_at,metadata)
  values (p_worker_id,v_seen_at,p_metadata)
  on conflict (worker_id) do update
    set last_seen_at = excluded.last_seen_at,
        metadata = excluded.metadata;

  return v_seen_at;
end;
$$;

create or replace function public.get_zip_worker_ops_metrics()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'queued', count(*) filter (where gv.status = 'uploaded'),
    'retry_due', count(*) filter (
      where gv.status = 'uploaded'
        and (gv.scan_next_attempt_at is null or gv.scan_next_attempt_at <= now())
    ),
    'scanning', count(*) filter (where gv.status = 'scanning'),
    'expired_leases', count(*) filter (
      where gv.status = 'scanning' and gv.scan_lease_expires_at <= now()
    ),
    'quarantined', count(*) filter (where gv.status = 'quarantined'),
    'cleanup_issues', count(*) filter (
      where case
        when jsonb_typeof(gv.scan_report->'cleanup_errors') = 'array'
          then jsonb_array_length(gv.scan_report->'cleanup_errors') > 0
        else false
      end
    ),
    'oldest_queued_at', min(coalesce(gv.upload_completed_at,gv.created_at)) filter (where gv.status = 'uploaded' and (gv.scan_next_attempt_at is null or gv.scan_next_attempt_at <= now())),
    'oldest_scanning_at', min(gv.scan_started_at) filter (where gv.status = 'scanning'),
    'workers', coalesce((
      select jsonb_agg(heartbeat.worker_data order by heartbeat.last_seen_at desc)
      from (
        select
          worker_id,
          last_seen_at,
          jsonb_build_object(
            'worker_id', worker_id,
            'last_seen_at', last_seen_at,
            'metadata', metadata
          ) as worker_data
        from public.zip_worker_heartbeats
        order by last_seen_at desc
        limit 100
      ) heartbeat
    ), '[]'::jsonb)
  )
  from public.game_versions gv
  where gv.status in ('uploaded','scanning','quarantined');
$$;

revoke all on function public.record_zip_worker_heartbeat(text,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.get_zip_worker_ops_metrics() from public, anon, authenticated, service_role;
grant execute on function public.record_zip_worker_heartbeat(text,jsonb) to service_role;
grant execute on function public.get_zip_worker_ops_metrics() to service_role;
