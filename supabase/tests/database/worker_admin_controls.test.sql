begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(17);

insert into auth.users(id,raw_user_meta_data) values
 ('11000000-0000-0000-0000-000000000101','{"display_name":"Worker controls admin"}'),
 ('11000000-0000-0000-0000-000000000102','{"display_name":"Worker controls player"}');
insert into public.user_roles(user_id,role) values
 ('11000000-0000-0000-0000-000000000101','admin');
insert into public.games(id,owner_id,slug,title,status) values
 ('21000000-0000-0000-0000-000000000101','11000000-0000-0000-0000-000000000102','worker-controls-test','Worker Controls Test','draft');
insert into public.game_versions(
 id,game_id,version_number,status,original_object_key,scan_attempts,
 scan_lease_token,scan_lease_expires_at,scan_report
) values
 ('31000000-0000-0000-0000-000000000101','21000000-0000-0000-0000-000000000101',1,'quarantined','quarantine/worker-controls/retry.zip',5,null,null,'{"reason":"transient_storage_error"}'),
 ('31000000-0000-0000-0000-000000000102','21000000-0000-0000-0000-000000000101',2,'scanning','quarantine/worker-controls/expired.zip',5,'41000000-0000-0000-0000-000000000102',now()-interval '2 minutes','{}'),
 ('31000000-0000-0000-0000-000000000103','21000000-0000-0000-0000-000000000101',3,'scanning','quarantine/worker-controls/active.zip',1,'41000000-0000-0000-0000-000000000103',now()+interval '5 minutes','{}');

select ok(not has_function_privilege('authenticated','public.admin_retry_quarantined_inspection(uuid,uuid,text)','EXECUTE'),'authenticated role cannot call service-role retry RPC');
select ok(not has_function_privilege('anon','public.admin_retry_quarantined_inspection(uuid,uuid,text)','EXECUTE'),'anonymous role cannot call retry RPC');
select set_config('request.jwt.claim.sub','11000000-0000-0000-0000-000000000102',true);
select set_config('request.jwt.claim.role','service_role',true);
select throws_ok($$select public.admin_retry_quarantined_inspection('11000000-0000-0000-0000-000000000102','31000000-0000-0000-0000-000000000101','Retry after transient R2 issue')$$,'42501','worker_admin_role_required','non-admin cannot retry a quarantined version');

select set_config('request.jwt.claim.sub','11000000-0000-0000-0000-000000000101',true);
select set_config('request.jwt.claim.role','service_role',true);
select lives_ok($$select public.admin_retry_quarantined_inspection('11000000-0000-0000-0000-000000000101','31000000-0000-0000-0000-000000000101','Retry after transient R2 issue')$$,'admin can retry a quarantined version with a reason');
select is((select status from public.game_versions where id='31000000-0000-0000-0000-000000000101'),'uploaded','manual retry returns version to uploaded queue');
select is((select scan_attempts from public.game_versions where id='31000000-0000-0000-0000-000000000101'),0,'manual retry resets bounded attempt counter');
select ok((select scan_next_attempt_at is not null from public.game_versions where id='31000000-0000-0000-0000-000000000101'),'manual retry schedules immediate worker eligibility');
select is((select action from public.worker_admin_audit_events where game_version_id='31000000-0000-0000-0000-000000000101'),'retry_requested','manual retry appends audit action');
select is((select reason from public.worker_admin_audit_events where game_version_id='31000000-0000-0000-0000-000000000101'),'Retry after transient R2 issue','manual retry persists operator reason');
select is((select actor_user_id from public.worker_admin_audit_events where game_version_id='31000000-0000-0000-0000-000000000101'),'11000000-0000-0000-0000-000000000101'::uuid,'manual retry derives actor from auth session');
select throws_ok($$select public.admin_retry_quarantined_inspection('11000000-0000-0000-0000-000000000101','31000000-0000-0000-0000-000000000101','Retry a second time')$$,'22023','worker_admin_version_not_retryable','already queued version cannot be retried again');

select lives_ok($$select public.admin_requeue_expired_inspection('11000000-0000-0000-0000-000000000101','31000000-0000-0000-0000-000000000102','Recover worker after expired lease')$$,'admin can requeue an expired inspection lease');
select is((select status from public.game_versions where id='31000000-0000-0000-0000-000000000102'),'uploaded','expired lease returns to uploaded queue');
select is((select scan_attempts from public.game_versions where id='31000000-0000-0000-0000-000000000102'),0,'expired lease recovery resets attempt counter');
select ok((select scan_lease_token is null and scan_lease_expires_at is null from public.game_versions where id='31000000-0000-0000-0000-000000000102'),'expired lease recovery clears stale fencing token');
select is((select action from public.worker_admin_audit_events where game_version_id='31000000-0000-0000-0000-000000000102'),'requeue_requested','expired lease recovery appends audit action');
select throws_ok($$select public.admin_requeue_expired_inspection('11000000-0000-0000-0000-000000000101','31000000-0000-0000-0000-000000000103','Recover active worker lease')$$,'22023','worker_admin_lease_not_expired','active lease cannot be manually requeued');

select * from finish();
rollback;
