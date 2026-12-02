-- Exercise the real submission/review/publish/rollback RPC sequence and
-- verify that each audit event reports the actual gate decision.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

insert into auth.users(id, raw_user_meta_data)
values
  ('47000000-0000-0000-0000-000000000001', '{"display_name":"Release owner"}'),
  ('47000000-0000-0000-0000-000000000002', '{"display_name":"Release reviewer"}');

insert into public.user_roles(user_id, role)
values
  ('47000000-0000-0000-0000-000000000001', 'developer'),
  ('47000000-0000-0000-0000-000000000002', 'reviewer');

insert into public.games(id, owner_id, slug, title, status)
values (
  '48000000-0000-0000-0000-000000000001',
  '47000000-0000-0000-0000-000000000001',
  'release-audit-flow-test',
  'Release Audit Flow Test',
  'published'
);

insert into public.game_versions(
  id, game_id, version_number, status, original_object_key, inspected_object_key, scan_report
) values
  ('49000000-0000-0000-0000-000000000001',
   '48000000-0000-0000-0000-000000000001', 1, 'published',
   'quarantine/v1.zip', 'games/48000000-0000-0000-0000-000000000001/versions/49000000-0000-0000-0000-000000000001/',
   '{"malware_scan":"clean"}'::jsonb),
  ('49000000-0000-0000-0000-000000000002',
   '48000000-0000-0000-0000-000000000001', 2, 'preview_ready',
   'quarantine/v2.zip', 'games/48000000-0000-0000-0000-000000000001/versions/49000000-0000-0000-0000-000000000002/',
   '{"malware_scan":"clean"}'::jsonb),
  ('49000000-0000-0000-0000-000000000003',
   '48000000-0000-0000-0000-000000000001', 3, 'preview_ready',
   'quarantine/v3.zip', 'games/48000000-0000-0000-0000-000000000001/versions/49000000-0000-0000-0000-000000000003/',
   '{"malware_scan":"clean"}'::jsonb);

update public.games
set published_version_id = '49000000-0000-0000-0000-000000000001'
where id = '48000000-0000-0000-0000-000000000001';

select is(
  public.submit_game_version_for_review(
    '49000000-0000-0000-0000-000000000002',
    '47000000-0000-0000-0000-000000000001',
    'Release audit regression test'
  )::text,
  'in_review',
  'owner can submit a clean preview-ready build'
);

select is(
  public.record_game_version_review(
    '49000000-0000-0000-0000-000000000002',
    '47000000-0000-0000-0000-000000000002',
    'technical', 'approved', 'Technical checks passed', '{}'::jsonb
  )::text,
  'in_review',
  'first approved gate keeps the version in review'
);

select is(
  public.record_game_version_review(
    '49000000-0000-0000-0000-000000000002',
    '47000000-0000-0000-0000-000000000002',
    'safety', 'approved', 'Safety checks passed', '{}'::jsonb
  )::text,
  'in_review',
  'second approved gate keeps the version in review'
);

select is(
  public.record_game_version_review(
    '49000000-0000-0000-0000-000000000002',
    '47000000-0000-0000-0000-000000000002',
    'learning_quality', 'approved', 'Learning quality passed', '{}'::jsonb
  )::text,
  'approved',
  'third approved gate completes review'
);

select is(
  (select count(*)::integer from public.game_release_events
   where game_version_id = '49000000-0000-0000-0000-000000000002'
     and event_type = 'review_approved'),
  3,
  'each of the three approved gate decisions is recorded as review_approved'
);

select is(
  (select count(*)::integer from public.game_release_events
   where game_version_id = '49000000-0000-0000-0000-000000000002'
     and event_type = 'review_rejected'),
  0,
  'approved gates are never mislabeled as review_rejected'
);

select is(
  (select count(*)::integer from public.game_release_events
   where game_version_id = '49000000-0000-0000-0000-000000000002'
     and details ->> 'decision' = 'approved'),
  3,
  'audit details preserve the approved decision for each gate'
);

select is(
  public.publish_game_version(
    '49000000-0000-0000-0000-000000000002',
    '47000000-0000-0000-0000-000000000001'
  ),
  '49000000-0000-0000-0000-000000000002'::uuid,
  'owner can publish after all three gates approve'
);

select is(
  (select published_version_id from public.games
   where id = '48000000-0000-0000-0000-000000000001'),
  '49000000-0000-0000-0000-000000000002'::uuid,
  'publish atomically moves the live pointer to version 2'
);

select is(
  (select status::text from public.game_versions
   where id = '49000000-0000-0000-0000-000000000001'),
  'superseded',
  'previous live version becomes superseded on publish'
);

select is(
  public.rollback_game_release(
    '48000000-0000-0000-0000-000000000001',
    '49000000-0000-0000-0000-000000000001',
    '47000000-0000-0000-0000-000000000001'
  ),
  '49000000-0000-0000-0000-000000000001'::uuid,
  'owner can roll back to the prior superseded version'
);

select is(
  (select published_version_id from public.games
   where id = '48000000-0000-0000-0000-000000000001'),
  '49000000-0000-0000-0000-000000000001'::uuid,
  'rollback atomically restores the live pointer to version 1'
);

select is(
  (select status::text from public.game_versions
   where id = '49000000-0000-0000-0000-000000000001'),
  'published',
  'rollback restores the target version to published'
);

select is(
  (select status::text from public.game_versions
   where id = '49000000-0000-0000-0000-000000000002'),
  'superseded',
  'rollback marks the replaced live version as superseded'
);

select ok(
  exists (select 1 from public.game_release_events
   where game_version_id = '49000000-0000-0000-0000-000000000001'
     and event_type = 'rolled_back'
     and details ->> 'replaced_version_id' = '49000000-0000-0000-0000-000000000002'),
  'rollback audit event records the version it replaced'
);

select is(
  public.submit_game_version_for_review(
    '49000000-0000-0000-0000-000000000003',
    '47000000-0000-0000-0000-000000000001',
    'Rejected build regression test'
  )::text,
  'in_review',
  'owner can submit another clean build for a separate review'
);

select is(
  public.record_game_version_review(
    '49000000-0000-0000-0000-000000000003',
    '47000000-0000-0000-0000-000000000002',
    'safety', 'rejected', 'Unsafe behavior found', '{}'::jsonb
  )::text,
  'rejected',
  'a rejected gate blocks the version'
);

select ok(
  exists (select 1 from public.game_release_events
   where game_version_id = '49000000-0000-0000-0000-000000000003'
     and event_type = 'review_rejected'
     and details ->> 'decision' = 'rejected'
     and details ->> 'gate' = 'safety'),
  'a rejected gate is correctly represented in the audit ledger'
);

select * from finish();
rollback;
