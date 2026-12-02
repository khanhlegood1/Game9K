-- Concurrent/retried upload completion must be idempotent at the database boundary.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

select ok(
  (select p.prosecdef from pg_proc p
   where p.oid = 'public.finalize_game_upload(uuid)'::regprocedure),
  'upload finalization RPC is SECURITY DEFINER'
);
select ok(
  has_function_privilege('service_role', 'public.finalize_game_upload(uuid)', 'EXECUTE'),
  'service role can finalize uploads'
);
select ok(
  not has_function_privilege('authenticated', 'public.finalize_game_upload(uuid)', 'EXECUTE'),
  'authenticated clients cannot finalize uploads directly'
);

insert into auth.users(id, raw_user_meta_data)
values ('41000000-0000-0000-0000-000000000001', '{"display_name":"Upload finalization test"}');
insert into public.games(id, owner_id, slug, title, status)
values (
  '42000000-0000-0000-0000-000000000001',
  '41000000-0000-0000-0000-000000000001',
  'upload-finalization-test',
  'Upload Finalization Test',
  'draft'
);
insert into public.game_versions(
  id, game_id, version_number, status, original_object_key,
  upload_expected_size_bytes, upload_expires_at
) values (
  '43000000-0000-0000-0000-000000000001',
  '42000000-0000-0000-0000-000000000001',
  1, 'upload_pending', 'quarantine/upload-finalization-test.zip',
  128, now() + interval '15 minutes'
);

create temporary table first_finalize as
select * from public.finalize_game_upload('43000000-0000-0000-0000-000000000001');
select is((select final_status::text from first_finalize), 'uploaded',
  'first completion transitions upload_pending to uploaded');
select is((select already_completed from first_finalize), false,
  'first completion is reported as newly finalized');

create temporary table finalized_timestamp as
select upload_completed_at from public.game_versions
where id = '43000000-0000-0000-0000-000000000001';

create temporary table second_finalize as
select * from public.finalize_game_upload('43000000-0000-0000-0000-000000000001');
select is((select final_status::text from second_finalize), 'uploaded',
  'repeated completion returns the existing uploaded state');
select is((select already_completed from second_finalize), true,
  'repeated completion is explicitly identified as idempotent');
select is(
  (select upload_completed_at from public.game_versions
   where id = '43000000-0000-0000-0000-000000000001'),
  (select upload_completed_at from finalized_timestamp),
  'repeated completion preserves the original completion timestamp'
);

select * from finish();
rollback;
