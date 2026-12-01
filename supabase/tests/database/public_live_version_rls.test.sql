-- Public live-version RLS correlation regression test.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(2);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%game_versions.id%'
   from pg_policy
   where polrelid = 'public.game_versions'::regclass
     and polname = 'game_versions_public_or_owner_read'),
  'public live-version policy correlates published_version_id to the outer game_versions row'
);

select ok(
  (select pg_get_expr(polqual, polrelid) like '%g.published_version_id%'
          and pg_get_expr(polqual, polrelid) like '%game_versions.id%'
          and pg_get_expr(polqual, polrelid) like '%published%'
   from pg_policy
   where polrelid = 'public.game_versions'::regclass
     and polname = 'game_versions_public_or_owner_read'),
  'public live-version policy requires a published game referencing that exact version'
);

select * from finish();
rollback;
