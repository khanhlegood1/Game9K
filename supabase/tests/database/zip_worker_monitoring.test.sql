begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(13);

insert into auth.users(id,raw_user_meta_data)
values ('11000000-0000-0000-0000-000000000111','{"display_name":"Worker monitoring test"}');
insert into public.games(id,owner_id,slug,title,status)
values ('21000000-0000-0000-0000-000000000111','11000000-0000-0000-0000-000000000111','worker-monitoring-test','Worker Monitoring Test','draft');
insert into public.game_versions(id,game_id,version_number,status,original_object_key,created_at,scan_report,scan_lease_expires_at)
values
 ('31000000-0000-0000-0000-000000000111','21000000-0000-0000-0000-000000000111',1,'uploaded','quarantine/monitoring/queued.zip',now()-interval '8 minutes','{}',null),
 ('31000000-0000-0000-0000-000000000112','21000000-0000-0000-0000-000000000111',2,'scanning','quarantine/monitoring/scanning.zip',now()-interval '2 minutes','{}',now()-interval '1 minute'),
 ('31000000-0000-0000-0000-000000000113','21000000-0000-0000-0000-000000000111',3,'quarantined','quarantine/monitoring/failed.zip',now()-interval '1 day','{"cleanup_errors":["delete_failed"]}',null);

select ok((select relrowsecurity from pg_class where oid='public.zip_worker_heartbeats'::regclass),'heartbeat table has RLS enabled');
select ok(not has_table_privilege('authenticated','public.zip_worker_heartbeats','SELECT'),'authenticated users cannot read heartbeat records directly');
select ok(not has_table_privilege('authenticated','public.zip_worker_heartbeats','INSERT'),'authenticated users cannot write heartbeat records directly');
select ok(not has_function_privilege('authenticated','public.record_zip_worker_heartbeat(text,jsonb)','EXECUTE'),'authenticated users cannot spoof worker heartbeats');
select ok(has_function_privilege('service_role','public.record_zip_worker_heartbeat(text,jsonb)','EXECUTE'),'service role can record worker heartbeats');
select ok(not has_function_privilege('anon','public.get_zip_worker_ops_metrics()','EXECUTE'),'anonymous users cannot read operations metrics');
select ok(has_function_privilege('service_role','public.get_zip_worker_ops_metrics()','EXECUTE'),'service role can read operations metrics');

select lives_ok($$select public.record_zip_worker_heartbeat('worker-ci-01','{"node":"v22","app":"game9k-zip-worker"}'::jsonb)$$,'worker heartbeat can be recorded');
select is((select metadata->>'node' from public.zip_worker_heartbeats where worker_id='worker-ci-01'),'v22','heartbeat stores bounded runtime metadata');
select ok((select last_seen_at is not null from public.zip_worker_heartbeats where worker_id='worker-ci-01'),'heartbeat records database timestamp');
select lives_ok($$select public.record_zip_worker_heartbeat('worker-ci-01','{"node":"v22.1"}'::jsonb)$$,'heartbeat updates an existing worker instance');
select is((select metadata->>'node' from public.zip_worker_heartbeats where worker_id='worker-ci-01'),'v22.1','heartbeat upsert refreshes metadata');
select is(public.get_zip_worker_ops_metrics()->>'queued','1','global metrics count queued jobs outside dashboard page limits');

select * from finish();
rollback;
