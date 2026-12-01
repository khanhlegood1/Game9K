-- Recover abandoned ZIP inspections safely and fence stale workers.
alter table public.game_versions
  add column if not exists scan_attempts integer not null default 0,
  add column if not exists scan_lease_token uuid,
  add column if not exists scan_lease_expires_at timestamptz;

-- Existing jobs claimed before leases were introduced become immediately reclaimable.
update public.game_versions
set scan_attempts = greatest(scan_attempts, 1),
    scan_lease_token = gen_random_uuid(),
    scan_lease_expires_at = coalesce(scan_started_at, now()) - interval '1 second'
where status = 'scanning'
  and scan_lease_expires_at is null;

alter table public.game_versions
  add constraint game_versions_scan_attempts_nonnegative
  check (scan_attempts >= 0);

drop function if exists public.claim_next_upload_for_inspection();

create function public.claim_next_upload_for_inspection()
returns table (
  version_id uuid,
  game_id uuid,
  original_object_key text,
  upload_expected_size_bytes bigint,
  scan_lease_token uuid,
  scan_attempts integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Exhausted jobs are terminally quarantined instead of being retried forever.
  update public.game_versions gv
  set status = 'quarantined',
      scan_lease_token = null,
      scan_lease_expires_at = null,
      scan_report = coalesce(gv.scan_report, '{}'::jsonb) ||
        jsonb_build_object(
          'status', 'rejected',
          'reason', 'scan_attempt_limit_exceeded',
          'scan_attempts', gv.scan_attempts,
          'recovered_at', now()
        )
  where gv.status = 'scanning'
    and gv.scan_lease_expires_at <= now()
    and gv.scan_attempts >= 5;

  return query
  with candidate as (
    select gv.id
    from public.game_versions gv
    where (
      (gv.status = 'uploaded' and gv.upload_completed_at is not null)
      or
      (gv.status = 'scanning' and gv.scan_lease_expires_at <= now())
    )
      and gv.scan_attempts < 5
    order by gv.upload_completed_at asc nulls first, gv.created_at asc
    for update skip locked
    limit 1
  )
  update public.game_versions gv
  set status = 'scanning',
      scan_started_at = now(),
      scan_attempts = gv.scan_attempts + 1,
      scan_lease_token = gen_random_uuid(),
      scan_lease_expires_at = now() + interval '5 minutes'
  from candidate
  where gv.id = candidate.id
  returning gv.id, gv.game_id, gv.original_object_key,
    gv.upload_expected_size_bytes, gv.scan_lease_token, gv.scan_attempts;
end;
$$;

create or replace function public.renew_upload_inspection_lease(
  p_version_id uuid,
  p_lease_token uuid,
  p_lease_seconds integer default 300
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if p_version_id is null or p_lease_token is null
    or p_lease_seconds not between 30 and 900 then
    raise exception 'invalid_scan_lease' using errcode = '22023';
  end if;

  update public.game_versions gv
  set scan_lease_expires_at = now() + make_interval(secs => p_lease_seconds)
  where gv.id = p_version_id
    and gv.status = 'scanning'
    and gv.scan_lease_token = p_lease_token
    and gv.scan_lease_expires_at > now();

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$$;

revoke all on function public.claim_next_upload_for_inspection() from public, anon, authenticated;
revoke all on function public.renew_upload_inspection_lease(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_next_upload_for_inspection() to service_role;
grant execute on function public.renew_upload_inspection_lease(uuid, uuid, integer) to service_role;
