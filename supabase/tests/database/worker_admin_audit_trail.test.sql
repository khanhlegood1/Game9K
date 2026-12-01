begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(15);
insert into auth.users(id,raw_user_meta_data) values
 ('11000000-0000-0000-0000-000000000091','{"display_name":"Worker audit admin"}'),
 ('11000000-0000-0000-0000-000000000092','{"display_name":"Worker audit player"}');
-- Auth bootstrap already grants the default player role to each new user.
insert into public.user_roles(user_id,role) values
 ('11000000-0000-0000-0000-000000000091','admin');
insert into public.games(id,owner_id,slug,title,status) values
 ('21000000-0000-0000-0000-000000000091','11000000-0000-0000-0000-000000000092','worker-audit-test','Worker Audit Test','draft');
insert into public.game_versions(id,game_id,version_number,status,original_object_key) values
 ('31000000-0000-0000-0000-000000000091','21000000-0000-0000-0000-000000000091',1,'quarantined','quarantine/worker-audit/test.zip');
select ok((select relrowsecurity from pg_class where oid='public.worker_admin_audit_events'::regclass),'audit table has RLS enabled');
select ok(not has_table_privilege('authenticated','public.worker_admin_audit_events','SELECT'),'authenticated users cannot read audit rows directly');
select ok(not has_table_privilege('authenticated','public.worker_admin_audit_events','INSERT'),'authenticated users cannot insert audit rows directly');
select ok(not has_table_privilege('authenticated','public.worker_admin_audit_events','UPDATE'),'authenticated users cannot update audit rows');
select ok(not has_table_privilege('authenticated','public.worker_admin_audit_events','DELETE'),'authenticated users cannot delete audit rows');
select ok(has_table_privilege('service_role','public.worker_admin_audit_events','SELECT'),'trusted server can read audit rows');
select ok(not has_function_privilege('authenticated','public.record_worker_admin_event(uuid,text,uuid,text,jsonb)','EXECUTE'),'authenticated callers cannot invoke service-role audit RPC');
select ok(not has_function_privilege('anon','public.record_worker_admin_event(uuid,text,uuid,text,jsonb)','EXECUTE'),'anonymous callers cannot invoke audit RPC');

select set_config('request.jwt.claim.sub','11000000-0000-0000-0000-000000000092',true);
select set_config('request.jwt.claim.role','service_role',true);
select throws_ok($$select public.record_worker_admin_event('11000000-0000-0000-0000-000000000092','retry_requested','31000000-0000-0000-0000-000000000091','test','{}'::jsonb)$$,'42501','worker_admin_role_required','non-admin cannot record privileged worker activity');
select set_config('request.jwt.claim.sub','11000000-0000-0000-0000-000000000091',true);
select set_config('request.jwt.claim.role','service_role',true);
select lives_ok($$select public.record_worker_admin_event('11000000-0000-0000-0000-000000000091','retry_requested','31000000-0000-0000-0000-000000000091','operator requested retry','{"source":"worker-ops-dashboard"}'::jsonb)$$,'admin can append a validated audit event');

select is((select actor_user_id from public.worker_admin_audit_events order by created_at desc,id desc limit 1),'11000000-0000-0000-0000-000000000091'::uuid,'actor identity is derived from authenticated session');
select is((select action from public.worker_admin_audit_events order by created_at desc,id desc limit 1),'retry_requested','audit action is persisted');
select is((select metadata->>'source' from public.worker_admin_audit_events order by created_at desc,id desc limit 1),'worker-ops-dashboard','structured metadata is persisted');
select throws_ok($$update public.worker_admin_audit_events set reason='tampered'$$,'55000','worker_admin_audit_events_are_append_only','audit events cannot be updated');
select throws_ok($$delete from public.worker_admin_audit_events$$,'55000','worker_admin_audit_events_are_append_only','audit events cannot be deleted');
select * from finish();
rollback;
