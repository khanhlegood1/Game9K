-- Ensure consolidated public/owner SELECT policies preserve both access paths.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(6);

select is(
  (select count(*)::integer from pg_policy
   where polrelid = 'public.creator_projects'::regclass
     and polcmd = 'r' and polname = 'creator_projects_public_or_owner_read'),
  1,
  'creator projects has one consolidated SELECT policy'
);
select ok(
  (select pg_get_expr(polqual, polrelid) like '%published%'
          and pg_get_expr(polqual, polrelid) like '%owner_id%'
   from pg_policy where polrelid = 'public.creator_projects'::regclass
     and polname = 'creator_projects_public_or_owner_read'),
  'creator projects policy preserves published and owner visibility'
);

select is(
  (select count(*)::integer from pg_policy
   where polrelid = 'public.game_versions'::regclass
     and polcmd = 'r' and polname = 'game_versions_public_or_owner_read'),
  1,
  'game versions has one consolidated SELECT policy'
);
select ok(
  (select pg_get_expr(polqual, polrelid) like '%g.owner_id%'
          and pg_get_expr(polqual, polrelid) like '%g.published_version_id%'
          and pg_get_expr(polqual, polrelid) like '%game_versions.id%'
   from pg_policy where polrelid = 'public.game_versions'::regclass
     and polname = 'game_versions_public_or_owner_read'),
  'game versions policy preserves owner and exact published-version visibility'
);

select is(
  (select count(*)::integer from pg_policy
   where polrelid = 'public.games'::regclass
     and polcmd = 'r' and polname = 'games_public_or_owner_read'),
  1,
  'games has one consolidated SELECT policy'
);
select ok(
  (select pg_get_expr(polqual, polrelid) like '%published%'
          and pg_get_expr(polqual, polrelid) like '%published_version_id%'
          and pg_get_expr(polqual, polrelid) like '%owner_id%'
   from pg_policy where polrelid = 'public.games'::regclass
     and polname = 'games_public_or_owner_read'),
  'games policy preserves published and owner visibility'
);

select * from finish();
rollback;
