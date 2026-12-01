begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(15);

insert into auth.users(id,raw_user_meta_data) values
 ('11000000-0000-0000-0000-000000000001','{"display_name":"Worker lease test"}');
insert into public.games(id,owner_id,slug,title,status)
 values('21000000-0000-0000-0000-000000000001',
 '11000000-0000-0000-0000-000000000001',
 'worker-lease-test','Worker Lease Test','draft');

insert into public.game_versions(
 id,game_id,version_number,status,original_object_key,
 upload_expected_size_bytes,upload_completed_at
) values
 ('31000000-0000-0000-0000-000000000001',
  '21000000-0000-0000-0000-000000000001',1,'uploaded',
  'quarantine/worker-lease/one.zip',100,now()-interval '10 minutes'),
 ('31000000-0000-0000-0000-000000000002',
  '21000000-0000-0000-0000-000000000001',2,'scanning',
  'quarantine/worker-lease/two.zip',100,now()-interval '20 minutes');

update public.game_versions
set scan_attempts=5, scan_lease_token=gen_random_uuid(),
    scan_lease_expires_at=now()-interval '1 second',
    scan_report='{"status":"processing"}'::jsonb
where id='31000000-0000-0000-0000-000000000002';

create temporary table first_claim as
select * from public.claim_next_upload_for_inspection();
select is((select version_id from first_claim),
 '31000000-0000-0000-0000-000000000001'::uuid,
 'worker claims the oldest completed upload');
select is((select scan_attempts from public.game_versions where id=(select version_id from first_claim)),
 1,'first claim increments the attempt counter');
select ok((select scan_lease_token is not null and scan_lease_expires_at > now()
 from public.game_versions where id=(select version_id from first_claim)),
 'claim creates a unique token and future lease expiry');

select ok(public.renew_upload_inspection_lease(
 (select version_id from first_claim),(select scan_lease_token from first_claim),300
 ),'current worker can renew its active lease');

update public.game_versions
set scan_lease_expires_at=now()-interval '1 second'
where id=(select version_id from first_claim);
create temporary table second_claim as
select * from public.claim_next_upload_for_inspection();
select is((select version_id from second_claim),
 '31000000-0000-0000-0000-000000000001'::uuid,
 'expired scanning job is reclaimed');
select is((select scan_attempts from second_claim),2,
 'reclaim increments the attempt counter');
select ok((select scan_lease_token from second_claim) <>
 (select scan_lease_token from first_claim),
 'reclaim rotates the lease token and fences the previous worker');

select is((select status::text from public.game_versions
 where id=(select version_id from second_claim)),
 'scanning','reclaimed job remains owned by the current lease');

create temporary table retry_result as
select * from public.schedule_upload_inspection_retry(
 (select version_id from second_claim),
 (select scan_lease_token from second_claim),
 'temporary_r2_unavailable'
);
select is((select retry_scheduled from retry_result),true,
 'transient failure schedules a retry');
select is((select status::text from public.game_versions
 where id=(select version_id from second_claim)),
 'uploaded','retry returns the job to the upload queue');
select ok((select scan_next_attempt_at > now() from public.game_versions
 where id=(select version_id from second_claim)),
 'retry is delayed using database time');
select ok(not has_function_privilege('authenticated',
 'public.schedule_upload_inspection_retry(uuid,uuid,text)', 'EXECUTE'),
 'retry RPC is unavailable to authenticated clients');
select ok(has_function_privilege('service_role',
 'public.schedule_upload_inspection_retry(uuid,uuid,text)', 'EXECUTE'),
 'retry RPC is executable by service_role');
select ok(not has_function_privilege('anon',
 'public.claim_next_upload_for_inspection()', 'EXECUTE'),
 'claim RPC remains unavailable to anon');
select ok(has_function_privilege('service_role',
 'public.claim_next_upload_for_inspection()', 'EXECUTE'),
 'claim RPC remains executable by service_role');

select * from finish();
rollback;
