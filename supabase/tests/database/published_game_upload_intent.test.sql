-- A published game can accept a new immutable build without moving its live pointer.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

select ok(
  (select p.prosecdef from pg_proc p
   where p.oid = 'public.create_game_upload_intent(uuid,uuid,text,bigint)'::regprocedure),
  'upload intent RPC remains SECURITY DEFINER'
);
select ok(
  has_function_privilege('service_role', 'public.create_game_upload_intent(uuid,uuid,text,bigint)', 'EXECUTE'),
  'service role can create upload intents'
);
select ok(
  not has_function_privilege('authenticated', 'public.create_game_upload_intent(uuid,uuid,text,bigint)', 'EXECUTE'),
  'authenticated clients cannot create upload intents directly'
);

insert into auth.users(id, raw_user_meta_data)
values ('44000000-0000-0000-0000-000000000001', '{"display_name":"Published upload test"}');
insert into public.user_roles(user_id, role)
values ('44000000-0000-0000-0000-000000000001', 'developer');
insert into public.games(id, owner_id, slug, title, status)
values (
  '45000000-0000-0000-0000-000000000001',
  '44000000-0000-0000-0000-000000000001',
  'published-upload-test',
  'Published Upload Test',
  'published'
);
insert into public.game_versions(
  id, game_id, version_number, status, original_object_key, scan_report
) values (
  '46000000-0000-0000-0000-000000000001',
  '45000000-0000-0000-0000-000000000001',
  1, 'published', 'inspected/published-upload-test/v1/', '{"malware_scan":"clean"}'::jsonb
);
update public.games
set published_version_id = '46000000-0000-0000-0000-000000000001'
where id = '45000000-0000-0000-0000-000000000001';

create temporary table created_intent as
select * from public.create_game_upload_intent(
  '45000000-0000-0000-0000-000000000001',
  '44000000-0000-0000-0000-000000000001',
  'game-update.zip',
  1024
);

select is((select version_number from created_intent), 2,
  'new upload receives the next immutable version number');
select is((select status::text from public.game_versions
  where id = (select version_id from created_intent)), 'upload_pending',
  'new version starts in upload_pending');
select is((select published_version_id from public.games
  where id = '45000000-0000-0000-0000-000000000001'),
  '46000000-0000-0000-0000-000000000001'::uuid,
  'existing live version pointer remains unchanged');
select is((select status::text from public.games
  where id = '45000000-0000-0000-0000-000000000001'), 'published',
  'game remains publicly published while the new version is prepared');
select ok((select object_key like 'quarantine/45000000-0000-0000-0000-000000000001/%'
  from created_intent), 'new build is placed in its private quarantine keyspace');

select * from finish();
rollback;
