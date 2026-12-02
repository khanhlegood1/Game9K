-- Runtime visibility matrix for PLAY, LEARN, KINSHIP, KREATE and LAUNCHPAD.
-- Disposable PostgreSQL CI only. Fixtures, grants and role changes are rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(52);

grant usage on schema public, extensions to anon, authenticated, service_role;
grant select on all tables in schema public to anon, authenticated, service_role;

insert into auth.users(id, raw_user_meta_data) values
 ('61000000-0000-0000-0000-000000000001','{"display_name":"Domain Player A"}'),
 ('61000000-0000-0000-0000-000000000002','{"display_name":"Domain Player B"}'),
 ('61000000-0000-0000-0000-000000000003','{"display_name":"Domain Reviewer"}'),
 ('61000000-0000-0000-0000-000000000004','{"display_name":"Domain Admin"}');
insert into public.user_roles(user_id, role) values
 ('61000000-0000-0000-0000-000000000003','reviewer'),
 ('61000000-0000-0000-0000-000000000004','admin');

-- PLAY catalogue and trusted, server-derived activity.
insert into public.games(id, owner_id, slug, title, status) values
 ('62000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','domain-live-game','Domain Live Game','published'),
 ('62000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000002','domain-draft-game','Domain Draft Game','draft');
insert into public.game_versions(id, game_id, version_number, status, original_object_key, scan_report) values
 ('63000000-0000-0000-0000-000000000001','62000000-0000-0000-0000-000000000001',1,'published','domain/live.zip','{"malware_scan":"clean"}'::jsonb),
 ('63000000-0000-0000-0000-000000000002','62000000-0000-0000-0000-000000000002',1,'uploaded','domain/draft.zip','{}'::jsonb);
update public.games set published_version_id='63000000-0000-0000-0000-000000000001'
where id='62000000-0000-0000-0000-000000000001';

insert into public.play_sessions(id, player_id, game_id, version_id, ended_at, active_seconds, xp_awarded) values
 ('64000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001',
  '62000000-0000-0000-0000-000000000001','63000000-0000-0000-0000-000000000001',now(),120,2);
insert into public.play_activity_events(session_id, player_id, event_type) values
 ('64000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','session_ended');
insert into public.xp_ledger(player_id,session_id,xp,reason) values
 ('61000000-0000-0000-0000-000000000001','64000000-0000-0000-0000-000000000001',2,'validated_play_time');
insert into public.daily_activity(player_id,activity_date,sessions_completed,active_seconds,xp_earned) values
 ('61000000-0000-0000-0000-000000000001',current_date,1,120,2);
insert into public.user_badges(player_id,badge_id) values
 ('61000000-0000-0000-0000-000000000001','first-session');

-- LEARN public curriculum and private learner progress.
insert into public.learning_paths(id,slug,title,description,topic,level,status,created_by) values
 ('65000000-0000-0000-0000-000000000001','domain-public-path','Domain Public Path','A public learning path for the runtime visibility matrix.','science','beginner','published','61000000-0000-0000-0000-000000000001'),
 ('65000000-0000-0000-0000-000000000002','domain-draft-path','Domain Draft Path','A private draft path for the runtime visibility matrix.','science','beginner','draft','61000000-0000-0000-0000-000000000002');
insert into public.learning_path_steps(id,path_id,game_id,step_order,title,objective,minimum_active_seconds) values
 ('66000000-0000-0000-0000-000000000001','65000000-0000-0000-0000-000000000001','62000000-0000-0000-0000-000000000001',1,'Public Game Step','Practice the published game in this learning path.',60),
 ('66000000-0000-0000-0000-000000000002','65000000-0000-0000-0000-000000000002','62000000-0000-0000-0000-000000000002',1,'Draft Game Step','Practice the draft game in this private path.',60);
insert into public.learning_path_enrollments(id,path_id,player_id,status) values
 ('67000000-0000-0000-0000-000000000001','65000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','active');

-- K1 published knowledge is visible only when its related game/path is public.
insert into public.knowledge_nodes(id,node_type,slug,title,description,level,status,created_by) values
 ('68000000-0000-0000-0000-000000000001','domain','domain-public-knowledge','Public Knowledge Domain','A published knowledge domain for visibility tests.','beginner','published','61000000-0000-0000-0000-000000000001'),
 ('68000000-0000-0000-0000-000000000002','domain','domain-draft-knowledge','Draft Knowledge Domain','A draft knowledge domain hidden from visitors.','beginner','draft','61000000-0000-0000-0000-000000000002');
insert into public.game_knowledge_mappings(game_id,node_id,mapping_strength,evidence_note,created_by) values
 ('62000000-0000-0000-0000-000000000001','68000000-0000-0000-0000-000000000001',3,'Public game maps to public knowledge.','61000000-0000-0000-0000-000000000001'),
 ('62000000-0000-0000-0000-000000000002','68000000-0000-0000-0000-000000000002',2,'Draft game mapping remains private.','61000000-0000-0000-0000-000000000002');
insert into public.learning_step_knowledge_mappings(step_id,node_id,relation,created_by) values
 ('66000000-0000-0000-0000-000000000001','68000000-0000-0000-0000-000000000001','primary','61000000-0000-0000-0000-000000000001'),
 ('66000000-0000-0000-0000-000000000002','68000000-0000-0000-0000-000000000002','primary','61000000-0000-0000-0000-000000000002');
insert into public.learning_step_completions(id,enrollment_id,path_id,step_id,player_id,game_id,play_session_id,active_seconds) values
 ('69000000-0000-0000-0000-000000000001','67000000-0000-0000-0000-000000000001','65000000-0000-0000-0000-000000000001',
  '66000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','62000000-0000-0000-0000-000000000001',
  '64000000-0000-0000-0000-000000000001',120);

-- KINSHIP: membership and challenge progress are scoped to circle membership.
insert into public.learning_circles(id,slug,title,description,topic,owner_id,status,max_members) values
 ('6a000000-0000-0000-0000-000000000001','domain-active-circle','Active Domain Circle','An active learning circle for RLS visibility checks.','science','61000000-0000-0000-0000-000000000001','active',10),
 ('6a000000-0000-0000-0000-000000000002','domain-archived-circle','Archived Domain Circle','An archived learning circle hidden from discovery.','science','61000000-0000-0000-0000-000000000002','archived',10);
insert into public.learning_circle_members(circle_id,player_id,member_role) values
 ('6a000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','owner');
insert into public.learning_circle_challenges(id,circle_id,created_by,title,description,target_completed_steps,starts_at,ends_at,status) values
 ('6b000000-0000-0000-0000-000000000001','6a000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001',
  'Circle Challenge','Complete verified learning steps together.',2,now()-interval '1 day',now()+interval '7 days','active');
insert into public.learning_circle_challenge_progress(challenge_id,player_id,completed_steps) values
 ('6b000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001',1),
 ('6b000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000002',2);

-- KREATE: public published project and feedback; unpublished project stays owner-only.
insert into public.creator_projects(id,owner_id,slug,title,summary,project_url,objective_id,status,feedback_enabled,published_at) values
 ('6c000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001','domain-public-project','Public Domain Project',
  'A published creator project used to validate public project and feedback visibility.',
  'https://example.com/public-project','68000000-0000-0000-0000-000000000001','published',true,now()),
 ('6c000000-0000-0000-0000-000000000002','61000000-0000-0000-0000-000000000002','domain-draft-project','Draft Domain Project',
  'A private draft creator project used to validate owner-only visibility.',
  'https://example.com/draft-project','68000000-0000-0000-0000-000000000002','draft',true,null);
insert into public.creator_project_feedback(project_id,author_id,feedback_type,content) values
 ('6c000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000002','helpful','This feedback is visible on a published project.');

-- LAUNCHPAD: published program/milestone are public; contribution evidence is author-only.
insert into public.launchpad_programs(id,slug,title,summary,status,starts_at,ends_at,created_by) values
 ('6d000000-0000-0000-0000-000000000001','domain-public-program','Public Domain Program',
  'A published milestone program for RLS visibility tests.','published',now()-interval '1 day',now()+interval '30 days','61000000-0000-0000-0000-000000000004'),
 ('6d000000-0000-0000-0000-000000000002','domain-draft-program','Draft Domain Program',
  'A private draft milestone program for RLS visibility tests.','draft',now()-interval '1 day',now()+interval '30 days','61000000-0000-0000-0000-000000000004');
insert into public.launchpad_milestones(id,program_id,slug,title,description,deliverables,game_version_id,status,starts_at,ends_at,created_by) values
 ('6e000000-0000-0000-0000-000000000001','6d000000-0000-0000-0000-000000000001','domain-open-milestone','Open Domain Milestone',
  'A public milestone tied to an immutable live version.','Submit a working demonstration and an explanation.',
  '63000000-0000-0000-0000-000000000001','open',now()-interval '1 day',now()+interval '7 days','61000000-0000-0000-0000-000000000004'),
 ('6e000000-0000-0000-0000-000000000002','6d000000-0000-0000-0000-000000000002','domain-draft-milestone','Draft Domain Milestone',
  'A draft milestone under an unpublished program.','Submit a working demonstration and an explanation.',
  '63000000-0000-0000-0000-000000000001','draft',now()-interval '1 day',now()+interval '7 days','61000000-0000-0000-0000-000000000004');
insert into public.launchpad_contributions(id,milestone_id,player_id,evidence_url,note,status,reviewed_at,reviewed_by,review_note) values
 ('6f000000-0000-0000-0000-000000000001','6e000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000001',
  'https://example.com/evidence-a','Evidence submitted by player A.','accepted',now(),'61000000-0000-0000-0000-000000000004','Accepted evidence.'),
 ('6f000000-0000-0000-0000-000000000002','6e000000-0000-0000-0000-000000000001','61000000-0000-0000-0000-000000000002',
  'https://example.com/evidence-b','Evidence submitted by player B.','submitted',null,null,'');

-- Anonymous visitor: curated public catalogue only; no player telemetry or evidence.
set local role anon;
select is((select count(*)::integer from public.learning_paths),1,'visitor sees published learning paths only');
select is((select count(*)::integer from public.learning_path_steps),1,'visitor sees steps in published paths only');
select is((select count(*)::integer from public.knowledge_nodes),1,'visitor sees published knowledge only');
select is((select count(*)::integer from public.game_knowledge_mappings),1,'visitor sees mappings for public games and nodes only');
select is((select count(*)::integer from public.learning_step_knowledge_mappings),1,'visitor sees mappings for published learning steps only');
select is((select count(*)::integer from public.learning_circles),1,'visitor sees active circles only');
select is((select count(*)::integer from public.learning_circle_challenges),0,'anonymous visitor cannot read authenticated circle challenges');
select is((select count(*)::integer from public.creator_projects),1,'visitor sees published creator projects only');
select is((select count(*)::integer from public.creator_project_feedback),1,'visitor sees feedback on published feedback-enabled projects');
select is((select count(*)::integer from public.launchpad_programs),1,'visitor sees published Launchpad programs only');
select is((select count(*)::integer from public.launchpad_milestones),1,'visitor sees open milestones in published programs only');
select is((select count(*)::integer from public.launchpad_contributions),0,'visitor cannot read contribution evidence');
select is((select count(*)::integer from public.play_sessions),0,'visitor cannot read play sessions');
select is((select count(*)::integer from public.xp_ledger),0,'visitor cannot read XP ledger');
reset role;

-- Player A: own learning progress, own contribution and member-only circle progress.
set local role authenticated;
select set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000001',true);
select is((select count(*)::integer from public.learning_path_enrollments),1,'player A reads own learning enrollment');
select is((select count(*)::integer from public.learning_step_completions),1,'player A reads own step completion');
select is((select count(*)::integer from public.learning_circle_members),1,'player A reads own circle membership');
select is((select count(*)::integer from public.learning_circle_challenge_progress),2,'circle member can read challenge progress for all circle participants');
select is((select count(*)::integer from public.creator_projects),1,'player A sees public project and no other owner draft');
select is((select count(*)::integer from public.creator_project_feedback),1,'player A sees feedback on published project');
select is((select count(*)::integer from public.launchpad_contributions),1,'player A reads only own Launchpad evidence');
select is((select count(*)::integer from public.play_sessions),0,'player A cannot read server-only play sessions');
select is((select count(*)::integer from public.xp_ledger),0,'player A cannot read server-only XP ledger');
reset role;

-- Player B: cannot inspect A's private progress or circle data, but can see own draft.
set local role authenticated;
select set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000002',true);
select is((select count(*)::integer from public.learning_path_enrollments),0,'player B cannot read A learning enrollment');
select is((select count(*)::integer from public.learning_step_completions),0,'player B cannot read A step completion');
select is((select count(*)::integer from public.learning_circle_members),0,'player B cannot read A circle membership');
select is((select count(*)::integer from public.learning_circle_challenge_progress),0,'non-member cannot read circle challenge progress');
select is((select count(*)::integer from public.creator_projects),2,'player B sees public project and own draft');
select is((select count(*)::integer from public.launchpad_contributions),1,'player B reads only own Launchpad evidence');
reset role;

-- Reviewer: review privileges do not bypass player-owned domain data policies.
set local role authenticated;
select set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000003',true);
select is((select count(*)::integer from public.learning_path_enrollments),0,'reviewer cannot read another player learning enrollment');
select is((select count(*)::integer from public.learning_step_completions),0,'reviewer cannot read another player learning completion');
select is((select count(*)::integer from public.learning_circle_members),0,'reviewer cannot read another player circle membership');
select is((select count(*)::integer from public.learning_circle_challenge_progress),0,'reviewer cannot read circle progress without membership');
select is((select count(*)::integer from public.creator_projects),1,'reviewer sees public creator projects but not private drafts');
select is((select count(*)::integer from public.launchpad_contributions),0,'reviewer cannot read another player Launchpad evidence');
select is((select count(*)::integer from public.play_sessions),0,'reviewer cannot read server-only play telemetry');
select is((select count(*)::integer from public.creator_project_feedback),1,'reviewer sees public feedback on published projects');
reset role;

-- Admin: admin role is not a browser-side RLS bypass; privileged data remains server-only.
set local role authenticated;
select set_config('request.jwt.claim.sub','61000000-0000-0000-0000-000000000004',true);
select is((select count(*)::integer from public.learning_path_enrollments),0,'admin client cannot read another player learning enrollment');
select is((select count(*)::integer from public.learning_step_completions),0,'admin client cannot read another player learning completion');
select is((select count(*)::integer from public.learning_circle_members),0,'admin client cannot read another player circle membership');
select is((select count(*)::integer from public.learning_circle_challenge_progress),0,'admin client cannot read circle progress without membership');
select is((select count(*)::integer from public.creator_projects),1,'admin client sees public creator projects but not private drafts');
select is((select count(*)::integer from public.launchpad_contributions),0,'admin client cannot read another player Launchpad evidence');
select is((select count(*)::integer from public.play_sessions),0,'admin client cannot read server-only play telemetry');
select is((select count(*)::integer from public.creator_project_feedback),1,'admin client sees public feedback on published projects');
reset role;

-- Trusted worker/service role intentionally sees server-side telemetry and all evidence.
set local role service_role;
select is((select count(*)::integer from public.play_sessions),1,'service role can read play sessions');
select is((select count(*)::integer from public.xp_ledger),1,'service role can read XP ledger');
select is((select count(*)::integer from public.daily_activity),1,'service role can read daily activity');
select is((select count(*)::integer from public.user_badges),1,'service role can read player badges');
select is((select count(*)::integer from public.learning_step_completions),1,'service role can read learning completions');
select is((select count(*)::integer from public.learning_circle_challenge_progress),2,'service role can read all circle progress');
select is((select count(*)::integer from public.launchpad_contributions),2,'service role can read all contribution evidence');
reset role;

select * from finish();
rollback;
