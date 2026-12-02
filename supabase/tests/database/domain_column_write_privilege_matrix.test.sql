-- Column-level INSERT/UPDATE grants can bypass table-level grant checks.
-- Verify no sensitive domain table exposes writable columns to API roles.
-- Disposable PostgreSQL CI only; catalog checks are rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(4);

select ok(not exists (
  select 1
  from unnest(array[
    'public.play_sessions'::regclass,
    'public.play_activity_events'::regclass,
    'public.xp_ledger'::regclass,
    'public.daily_activity'::regclass,
    'public.daily_quest_progress'::regclass,
    'public.user_badges'::regclass,
    'public.learning_path_enrollments'::regclass,
    'public.learning_step_completions'::regclass,
    'public.knowledge_nodes'::regclass,
    'public.game_knowledge_mappings'::regclass,
    'public.learning_step_knowledge_mappings'::regclass,
    'public.learning_circles'::regclass,
    'public.learning_circle_members'::regclass,
    'public.learning_circle_challenges'::regclass,
    'public.learning_circle_challenge_progress'::regclass,
    'public.creator_projects'::regclass,
    'public.creator_project_feedback'::regclass,
    'public.launchpad_programs'::regclass,
    'public.launchpad_milestones'::regclass,
    'public.launchpad_contributions'::regclass,
    'public.game_versions'::regclass,
    'public.review_decisions'::regclass
  ]) as target(relid)
  join pg_attribute a on a.attrelid=target.relid
  where a.attnum > 0 and not a.attisdropped
    and has_column_privilege('anon', a.attrelid, a.attname, 'INSERT')
), 'anon has no column-level INSERT grants on sensitive domain tables');

select ok(not exists (
  select 1
  from unnest(array[
    'public.play_sessions'::regclass,
    'public.play_activity_events'::regclass,
    'public.xp_ledger'::regclass,
    'public.daily_activity'::regclass,
    'public.daily_quest_progress'::regclass,
    'public.user_badges'::regclass,
    'public.learning_path_enrollments'::regclass,
    'public.learning_step_completions'::regclass,
    'public.knowledge_nodes'::regclass,
    'public.game_knowledge_mappings'::regclass,
    'public.learning_step_knowledge_mappings'::regclass,
    'public.learning_circles'::regclass,
    'public.learning_circle_members'::regclass,
    'public.learning_circle_challenges'::regclass,
    'public.learning_circle_challenge_progress'::regclass,
    'public.creator_projects'::regclass,
    'public.creator_project_feedback'::regclass,
    'public.launchpad_programs'::regclass,
    'public.launchpad_milestones'::regclass,
    'public.launchpad_contributions'::regclass,
    'public.game_versions'::regclass,
    'public.review_decisions'::regclass
  ]) as target(relid)
  join pg_attribute a on a.attrelid=target.relid
  where a.attnum > 0 and not a.attisdropped
    and has_column_privilege('anon', a.attrelid, a.attname, 'UPDATE')
), 'anon has no column-level UPDATE grants on sensitive domain tables');

select ok(not exists (
  select 1
  from unnest(array[
    'public.play_sessions'::regclass,
    'public.play_activity_events'::regclass,
    'public.xp_ledger'::regclass,
    'public.daily_activity'::regclass,
    'public.daily_quest_progress'::regclass,
    'public.user_badges'::regclass,
    'public.learning_path_enrollments'::regclass,
    'public.learning_step_completions'::regclass,
    'public.knowledge_nodes'::regclass,
    'public.game_knowledge_mappings'::regclass,
    'public.learning_step_knowledge_mappings'::regclass,
    'public.learning_circles'::regclass,
    'public.learning_circle_members'::regclass,
    'public.learning_circle_challenges'::regclass,
    'public.learning_circle_challenge_progress'::regclass,
    'public.creator_projects'::regclass,
    'public.creator_project_feedback'::regclass,
    'public.launchpad_programs'::regclass,
    'public.launchpad_milestones'::regclass,
    'public.launchpad_contributions'::regclass,
    'public.game_versions'::regclass,
    'public.review_decisions'::regclass
  ]) as target(relid)
  join pg_attribute a on a.attrelid=target.relid
  where a.attnum > 0 and not a.attisdropped
    and has_column_privilege('authenticated', a.attrelid, a.attname, 'INSERT')
), 'authenticated has no column-level INSERT grants on sensitive domain tables');

select ok(not exists (
  select 1
  from unnest(array[
    'public.play_sessions'::regclass,
    'public.play_activity_events'::regclass,
    'public.xp_ledger'::regclass,
    'public.daily_activity'::regclass,
    'public.daily_quest_progress'::regclass,
    'public.user_badges'::regclass,
    'public.learning_path_enrollments'::regclass,
    'public.learning_step_completions'::regclass,
    'public.knowledge_nodes'::regclass,
    'public.game_knowledge_mappings'::regclass,
    'public.learning_step_knowledge_mappings'::regclass,
    'public.learning_circles'::regclass,
    'public.learning_circle_members'::regclass,
    'public.learning_circle_challenges'::regclass,
    'public.learning_circle_challenge_progress'::regclass,
    'public.creator_projects'::regclass,
    'public.creator_project_feedback'::regclass,
    'public.launchpad_programs'::regclass,
    'public.launchpad_milestones'::regclass,
    'public.launchpad_contributions'::regclass,
    'public.game_versions'::regclass,
    'public.review_decisions'::regclass
  ]) as target(relid)
  join pg_attribute a on a.attrelid=target.relid
  where a.attnum > 0 and not a.attisdropped
    and has_column_privilege('authenticated', a.attrelid, a.attname, 'UPDATE')
), 'authenticated has no column-level UPDATE grants on sensitive domain tables');

select * from finish();
rollback;
