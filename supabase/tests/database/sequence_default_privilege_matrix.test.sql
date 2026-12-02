-- Verify API roles do not inherit sequence or default object write grants.
-- Catalog-only checks run against disposable PostgreSQL in Database CI.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(3);

select ok(not exists (
  select 1
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  cross join (values ('anon'::name), ('authenticated'::name)) as role_name(name)
  where n.nspname='public'
    and c.relkind='S'
    and (
      has_sequence_privilege(role_name.name, c.oid, 'USAGE')
      or has_sequence_privilege(role_name.name, c.oid, 'SELECT')
      or has_sequence_privilege(role_name.name, c.oid, 'UPDATE')
    )
), 'anon and authenticated have no privileges on public sequences');

select ok(not exists (
  select 1
  from pg_default_acl d
  cross join lateral aclexplode(d.defaclacl) acl
  where d.defaclnamespace='public'::regnamespace
    and d.defaclobjtype='S'
    and acl.grantee in (
      0,
      (select oid from pg_roles where rolname='anon'),
      (select oid from pg_roles where rolname='authenticated')
    )
    and acl.privilege_type in ('USAGE','SELECT','UPDATE')
), 'PUBLIC, anon and authenticated receive no default sequence privileges in public');

select ok(not exists (
  select 1
  from pg_default_acl d
  cross join lateral aclexplode(d.defaclacl) acl
  where d.defaclnamespace='public'::regnamespace
    and d.defaclobjtype='r'
    and acl.grantee in (
      0,
      (select oid from pg_roles where rolname='anon'),
      (select oid from pg_roles where rolname='authenticated')
    )
    and acl.privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER')
), 'PUBLIC, anon and authenticated receive no default table write privileges in public');

select * from finish();
rollback;
