-- Verify API roles can resolve objects in public but cannot create objects there.
-- Schema CREATE would let an API role add objects in an exposed schema.
-- Disposable PostgreSQL CI only; no hosted project or production data is accessed.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(4);

select ok(has_schema_privilege('anon','public','USAGE'),
  'anon retains USAGE on the public schema');
select ok(has_schema_privilege('authenticated','public','USAGE'),
  'authenticated retains USAGE on the public schema');
select ok(not has_schema_privilege('anon','public','CREATE'),
  'anon cannot CREATE objects in the public schema');
select ok(not has_schema_privilege('authenticated','public','CREATE'),
  'authenticated cannot CREATE objects in the public schema');

select * from finish();
rollback;
