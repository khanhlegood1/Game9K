-- Retry transient ZIP inspection failures with bounded exponential backoff.
alter table public.game_versions
  add column if not exists scan_next_attempt_at timestamptz;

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
  update public.game_versions gv
  set status = 'quarantined',
      scan_lease_token = null,
      scan_lease_expires_at = null,
      scan_next_attempt_at = null,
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
      (gv.status = 'uploaded' and gv.upload_completed_at is not null
        and (gv.scan_next_attempt_at is null or gv.scan_next_attempt_at <= now()))
      or
      (gv.status = 'scanning' and gv.scan_lease_expires_at <= now())
    )
      and gv.scan_attempts < 5
    order by gv.scan_next_attempt_at asc nulls first,
      gv.upload_completed_at asc nulls first, gv.created_at asc
    for update skip locked
    limit 1
  )
  update public.game_versions gv
  set status = 'scanning',
      scan_started_at = now(),
      scan_attempts = gv.scan_attempts + 1,
      scan_lease_token = gen_random_uuid(),
      scan_lease_expires_at = now() + interval '5 minutes',
      scan_next_attempt_at = null
  from candidate
  where gv.id = candidate.id
  returning gv.id, gv.game_id, gv.original_object_key,
    gv.upload_expected_size_bytes, gv.scan_lease_token, gv.scan_attempts;
end;
$$;

-- DROP/CREATE resets function ACLs, so restore service-role-only execution.
revoke all on function public.claim_next_upload_for_inspection() from public, anon, authenticated;
grant execute on function public.claim_next_upload_for_inspection() to service_role;

create or replace function public.schedule_upload_inspection_retry(
  p_version_id uuid,
  p_lease_token uuid,
  p_reason text
)
returns table (retry_scheduled boolean, retry_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempts integer;
  v_retry_at timestamptz;
begin
  if p_version_id is null or p_lease_token is null
    or p_reason is null or length(p_reason) < 1 or length(p_reason) > 240 then
    raise exception 'invalid_scan_retry' using errcode = '22023';
  end if;

  select gv.scan_attempts into v_attempts
  from public.game_versions gv
  where gv.id = p_version_id
    and gv.status = 'scanning'
    and gv.scan_lease_token = p_lease_token
    and gv.scan_lease_expires_at > now()
  for update;

  if not found then
    return query select false, null::timestamptz;
    return;
  end if;

  if v_attempts >= 5 then
    update public.game_versions gv
    set status = 'quarantined',
        scan_lease_token = null,
        scan_lease_expires_at = null,
        scan_next_attempt_at = null,
        scan_report = coalesce(gv.scan_report, '{}'::jsonb) ||
          jsonb_build_object('status','rejected','reason',p_reason,
            'scan_attempts',v_attempts,'retry_exhausted',true)
    where gv.id = p_version_id;
    return query select false, null::timestamptz;
    return;
  end if;

  v_retry_at := now() + make_interval(secs =>
    least(900, (30 * power(2, greatest(v_attempts - 1, 0)))::integer));

  update public.game_versions gv
  set status = 'uploaded',
      scan_lease_token = null,
      scan_lease_expires_at = null,
      scan_next_attempt_at = v_retry_at,
      scan_report = coalesce(gv.scan_report, '{}'::jsonb) ||
        jsonb_build_object('status','retrying','reason',p_reason,
          'scan_attempts',v_attempts,'retry_at',v_retry_at)
  where gv.id = p_version_id;

  return query select true, v_retry_at;
end;
$$;

revoke all on function public.schedule_upload_inspection_retry(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.schedule_upload_inspection_retry(uuid, uuid, text) to service_role;
