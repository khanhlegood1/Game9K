begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(16);

-- Fixed identities; the auth.users trigger creates each user's player role.
insert into auth.users(id,raw_user_meta_data) values
 ('10000000-0000-0000-0000-000000000001','{"display_name":"Launchpad admin"}'),
 ('10000000-0000-0000-0000-000000000002','{"display_name":"Launchpad player"}');
insert into public.user_roles(user_id,role)
 values('10000000-0000-0000-0000-000000000001','admin');

-- The milestone must bind to a version that is both published and the game's live version.
-- Fixture scan report models a build that passed the mandatory production malware gate.
set constraints all deferred;
insert into public.games(id,owner_id,slug,title,status,published_version_id)
 values(
  '20000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'launchpad-test-game','Launchpad Test Game','published',
  '30000000-0000-0000-0000-000000000001'
 );
insert into public.game_versions(id,game_id,version_number,status,original_object_key,scan_report)
 values(
  '30000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001',1,'published','test/launchpad/game-v1.zip',
  '{"malware_scan":"clean"}'::jsonb
 );

create temporary table launchpad_test_ids(
 program_id uuid,
 milestone_id uuid,
 contribution_id uuid
);
insert into launchpad_test_ids default values;

update launchpad_test_ids set program_id=public.admin_save_launchpad_program(
 '10000000-0000-0000-0000-000000000001',null,
 'launchpad-happy-path','Launchpad Happy Path',
 'An integration test program that verifies the full evidence review workflow.',
 now()-interval '1 day',now()+interval '30 days'
);
select ok((select program_id is not null from launchpad_test_ids),'admin creates a program');
select is((select status from public.launchpad_programs where id=(select program_id from launchpad_test_ids)),
 'draft','new program starts as draft');

update launchpad_test_ids set milestone_id=public.admin_save_launchpad_milestone(
 '10000000-0000-0000-0000-000000000001',null,
 (select program_id from launchpad_test_ids),
 'first-delivery','First Delivery',
 'Deliver a meaningful improvement to the selected game build.',
 'Submit a working demonstration and a short explanation of the completed improvement.',
 '30000000-0000-0000-0000-000000000001',
 now()-interval '1 day',now()+interval '7 days'
);
select ok((select milestone_id is not null from launchpad_test_ids),'admin creates a milestone');
select is((select game_version_id from public.launchpad_milestones where id=(select milestone_id from launchpad_test_ids)),
 '30000000-0000-0000-0000-000000000001'::uuid,'milestone binds to the exact immutable game version');
select is((select status from public.launchpad_milestones where id=(select milestone_id from launchpad_test_ids)),
 'draft','milestone remains draft until program publish');

select lives_ok(
 $$select public.admin_publish_launchpad_program(
  '10000000-0000-0000-0000-000000000001',
  (select program_id from launchpad_test_ids)
 )$$,
 'admin publishes the program'
);
select is((select status from public.launchpad_programs where id=(select program_id from launchpad_test_ids)),
 'published','program transitions to published');
select is((select status from public.launchpad_milestones where id=(select milestone_id from launchpad_test_ids)),
 'open','publishing the program opens its draft milestone');

update launchpad_test_ids set contribution_id=public.k4_submit_launchpad_contribution(
 '10000000-0000-0000-0000-000000000002',
 (select milestone_id from launchpad_test_ids),
 'https://example.com/launchpad-evidence',
 'Completed the requested improvement and attached a working demonstration.'
);
select ok((select contribution_id is not null from launchpad_test_ids),'player submits evidence');
select is((select status from public.launchpad_contributions where id=(select contribution_id from launchpad_test_ids)),
 'submitted','new evidence waits for review');
select is((select player_id from public.launchpad_contributions where id=(select contribution_id from launchpad_test_ids)),
 '10000000-0000-0000-0000-000000000002'::uuid,'evidence is attributed to the submitting player');

select lives_ok(
 $$select public.admin_review_launchpad_contribution(
  '10000000-0000-0000-0000-000000000001',
  (select contribution_id from launchpad_test_ids),
  'accepted','Evidence verified in the integration test.'
 )$$,
 'admin accepts the submitted evidence'
);
select is((select status from public.launchpad_contributions where id=(select contribution_id from launchpad_test_ids)),
 'accepted','review changes contribution status to accepted');
select is((select reviewed_by from public.launchpad_contributions where id=(select contribution_id from launchpad_test_ids)),
 '10000000-0000-0000-0000-000000000001'::uuid,'review records the responsible admin');
select ok((select reviewed_at is not null and review_note='Evidence verified in the integration test.'
 from public.launchpad_contributions where id=(select contribution_id from launchpad_test_ids)),
 'review timestamp and note are persisted');

select * from finish();
rollback;
