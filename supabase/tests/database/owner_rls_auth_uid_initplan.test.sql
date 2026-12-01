-- Regression tests for auth.uid() initplan optimizations.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%( SELECT auth.uid()%' 
   from pg_policy where polrelid = 'public.creator_projects'::regclass
     and polname = 'creator_projects_public_or_owner_read'),
  'creator project owner policy initializes auth.uid() once'
);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%( SELECT auth.uid()%'
   from pg_policy where polrelid = 'public.launchpad_contributions'::regclass
     and polname = 'Players read own Launchpad contributions'),
  'Launchpad contribution owner policy initializes auth.uid() once'
);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%( SELECT auth.uid()%'
   from pg_policy where polrelid = 'public.learning_circle_challenge_progress'::regclass
     and polname = 'Circle members read challenge progress'),
  'circle challenge progress policy initializes auth.uid() once'
);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%( SELECT auth.uid()%'
   from pg_policy where polrelid = 'public.learning_circle_members'::regclass
     and polname = 'Players read own circle memberships'),
  'circle membership owner policy initializes auth.uid() once'
);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%( SELECT auth.uid()%'
   from pg_policy where polrelid = 'public.learning_path_enrollments'::regclass
     and polname = 'Players read own learning enrollments'),
  'learning enrollment owner policy initializes auth.uid() once'
);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%( SELECT auth.uid()%'
   from pg_policy where polrelid = 'public.learning_step_completions'::regclass
     and polname = 'Players read own learning step completions'),
  'learning completion owner policy initializes auth.uid() once'
);

select * from finish();
rollback;
