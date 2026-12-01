-- Audited, transactional controls for manual ZIP inspection recovery.
create or replace function public.admin_retry_quarantined_inspection(
  p_version_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_version public.game_versions%rowtype;
  v_event_id uuid;
begin
  if v_actor is null then
    raise exception 'worker_admin_actor_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = v_actor and ur.role = 'admin'::public.app_role
  ) then
    raise exception 'worker_admin_role_required' using errcode = '42501';
  end if;
  if p_version_id is null or p_reason is null
    or char_length(btrim(p_reason)) < 8 or char_length(p_reason) > 500 then
    raise exception 'worker_admin_reason_invalid' using errcode = '22023';
  end if;

  select * into v_version
  from public.game_versions gv
  where gv.id = p_version_id
  for update;

  if not found or v_version.status <> 'quarantined'
    or v_version.original_object_key is null
    or btrim(v_version.original_object_key) = '' then
    raise exception 'worker_admin_version_not_retryable' using errcode = '22023';
  end if;

  insert into public.worker_admin_audit_events(
    actor_user_id, action, game_version_id, reason, metadata
  ) values (
    v_actor, 'retry_requested', p_version_id, btrim(p_reason),
    jsonb_build_object(
      'previous_status', v_version.status,
      'previous_attempts', v_version.scan_attempts,
      'previous_reason', left(coalesce(v_version.scan_report->>'reason',''),240)
    )
  ) returning id into v_event_id;

  update public.game_versions
  set status = 'uploaded',
      scan_attempts = 0,
      scan_lease_token = null,
      scan_lease_expires_at = null,
      scan_next_attempt_at = now()
  where id = p_version_id;

  return v_event_id;
end;
$$;

create or replace function public.admin_requeue_expired_inspection(
  p_version_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_version public.game_versions%rowtype;
  v_event_id uuid;
begin
  if v_actor is null then
    raise exception 'worker_admin_actor_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = v_actor and ur.role = 'admin'::public.app_role
  ) then
    raise exception 'worker_admin_role_required' using errcode = '42501';
  end if;
  if p_version_id is null or p_reason is null
    or char_length(btrim(p_reason)) < 8 or char_length(p_reason) > 500 then
    raise exception 'worker_admin_reason_invalid' using errcode = '22023';
  end if;

  select * into v_version
  from public.game_versions gv
  where gv.id = p_version_id
  for update;

  if not found or v_version.status <> 'scanning'
    or v_version.scan_lease_expires_at is null
    or v_version.scan_lease_expires_at > now() then
    raise exception 'worker_admin_lease_not_expired' using errcode = '22023';
  end if;

  insert into public.worker_admin_audit_events(
    actor_user_id, action, game_version_id, reason, metadata
  ) values (
    v_actor, 'requeue_requested', p_version_id, btrim(p_reason),
    jsonb_build_object(
      'previous_status', v_version.status,
      'previous_attempts', v_version.scan_attempts,
      'previous_lease_expires_at', v_version.scan_lease_expires_at
    )
  ) returning id into v_event_id;

  update public.game_versions
  set status = 'uploaded',
      scan_attempts = 0,
      scan_lease_token = null,
      scan_lease_expires_at = null,
      scan_next_attempt_at = now()
  where id = p_version_id;

  return v_event_id;
end;
$$;

revoke all on function public.admin_retry_quarantined_inspection(uuid,text) from public, anon, service_role;
revoke all on function public.admin_requeue_expired_inspection(uuid,text) from public, anon, service_role;
grant execute on function public.admin_retry_quarantined_inspection(uuid,text) to authenticated;
grant execute on function public.admin_requeue_expired_inspection(uuid,text) to authenticated;
