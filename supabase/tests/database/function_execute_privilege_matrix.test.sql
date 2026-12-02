-- Direct EXECUTE boundary checks for the append-only worker audit trigger guard.
-- Catalog/ACL-only; run against disposable PostgreSQL in Database CI.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(5);

select ok(not exists (
  select 1
  from pg_proc p
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) acl
  where p.oid='public.prevent_worker_admin_audit_mutation()'::regprocedure
    and acl.grantee=0
    and acl.privilege_type='EXECUTE'
), 'PUBLIC has no direct EXECUTE grant on the audit trigger guard');

select ok(not has_function_privilege(
  'anon','public.prevent_worker_admin_audit_mutation()'::regprocedure,'EXECUTE'
), 'anon cannot execute the audit trigger guard');

select ok(not has_function_privilege(
  'authenticated','public.prevent_worker_admin_audit_mutation()'::regprocedure,'EXECUTE'
), 'authenticated cannot execute the audit trigger guard');

select ok(not has_function_privilege(
  'service_role','public.prevent_worker_admin_audit_mutation()'::regprocedure,'EXECUTE'
), 'service_role cannot execute the audit trigger guard directly');

select ok(
  has_function_privilege('authenticated','public.has_current_user_role(public.app_role)'::regprocedure,'EXECUTE'),
  'has_current_user_role(app_role) retains authenticated EXECUTE'
);

select * from finish();
rollback;
