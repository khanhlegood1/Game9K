-- Worker administration RPCs are callable only with the server's service-role JWT.
-- The trusted server passes the authenticated actor ID; SQL verifies that actor is an admin.
drop function if exists public.admin_retry_quarantined_inspection(uuid,text);
drop function if exists public.admin_requeue_expired_inspection(uuid,text);
drop function if exists public.record_worker_admin_event(text,uuid,text,jsonb);

create function public.admin_retry_quarantined_inspection(p_actor_user_id uuid,p_version_id uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid:=p_actor_user_id; g public.game_versions%rowtype; e uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' or v is null then raise exception 'worker_admin_service_role_required' using errcode='42501'; end if;
 if not exists(select 1 from public.user_roles where user_id=v and role='admin'::public.app_role) then raise exception 'worker_admin_role_required' using errcode='42501'; end if;
 if p_version_id is null or p_reason is null or char_length(btrim(p_reason))<8 or char_length(p_reason)>500 then raise exception 'worker_admin_reason_invalid' using errcode='22023'; end if;
 select * into g from public.game_versions where id=p_version_id for update;
 if not found or g.status<>'quarantined' or g.original_object_key is null or btrim(g.original_object_key)='' then raise exception 'worker_admin_version_not_retryable' using errcode='22023'; end if;
 insert into public.worker_admin_audit_events(actor_user_id,action,game_version_id,reason,metadata) values(v,'retry_requested',p_version_id,btrim(p_reason),jsonb_build_object('previous_status',g.status,'previous_attempts',g.scan_attempts,'previous_reason',left(coalesce(g.scan_report->>'reason',''),240))) returning id into e;
 update public.game_versions set status='uploaded',scan_attempts=0,scan_lease_token=null,scan_lease_expires_at=null,scan_next_attempt_at=now() where id=p_version_id;
 return e;
end; $$;

create function public.admin_requeue_expired_inspection(p_actor_user_id uuid,p_version_id uuid,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid:=p_actor_user_id; g public.game_versions%rowtype; e uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' or v is null then raise exception 'worker_admin_service_role_required' using errcode='42501'; end if;
 if not exists(select 1 from public.user_roles where user_id=v and role='admin'::public.app_role) then raise exception 'worker_admin_role_required' using errcode='42501'; end if;
 if p_version_id is null or p_reason is null or char_length(btrim(p_reason))<8 or char_length(p_reason)>500 then raise exception 'worker_admin_reason_invalid' using errcode='22023'; end if;
 select * into g from public.game_versions where id=p_version_id for update;
 if not found or g.status<>'scanning' or g.scan_lease_expires_at is null or g.scan_lease_expires_at>now() then raise exception 'worker_admin_lease_not_expired' using errcode='22023'; end if;
 insert into public.worker_admin_audit_events(actor_user_id,action,game_version_id,reason,metadata) values(v,'requeue_requested',p_version_id,btrim(p_reason),jsonb_build_object('previous_status',g.status,'previous_attempts',g.scan_attempts,'previous_lease_expires_at',g.scan_lease_expires_at)) returning id into e;
 update public.game_versions set status='uploaded',scan_attempts=0,scan_lease_token=null,scan_lease_expires_at=null,scan_next_attempt_at=now() where id=p_version_id;
 return e;
end; $$;

create function public.record_worker_admin_event(p_actor_user_id uuid,p_action text,p_game_version_id uuid default null,p_reason text default '',p_metadata jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare e uuid;
begin
 if coalesce(current_setting('request.jwt.claim.role',true),'')<>'service_role' or p_actor_user_id is null then raise exception 'worker_admin_service_role_required' using errcode='42501'; end if;
 if not exists(select 1 from public.user_roles where user_id=p_actor_user_id and role='admin'::public.app_role) then raise exception 'worker_admin_role_required' using errcode='42501'; end if;
 if p_action not in('retry_requested','requeue_requested','quarantine_requested','reconciliation_apply_requested','inspection_replay_requested') then raise exception 'worker_admin_action_invalid' using errcode='22023'; end if;
 if p_reason is null or char_length(p_reason)>500 or p_metadata is null or jsonb_typeof(p_metadata)<>'object' or octet_length(p_metadata::text)>8192 then raise exception 'worker_admin_audit_payload_invalid' using errcode='22023'; end if;
 insert into public.worker_admin_audit_events(actor_user_id,action,game_version_id,reason,metadata) values(p_actor_user_id,p_action,p_game_version_id,p_reason,p_metadata) returning id into e;
 return e;
end; $$;

revoke all on function public.admin_retry_quarantined_inspection(uuid,uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.admin_requeue_expired_inspection(uuid,uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.record_worker_admin_event(uuid,text,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.admin_retry_quarantined_inspection(uuid,uuid,text) to service_role;
grant execute on function public.admin_requeue_expired_inspection(uuid,uuid,text) to service_role;
grant execute on function public.record_worker_admin_event(uuid,text,uuid,text,jsonb) to service_role;
