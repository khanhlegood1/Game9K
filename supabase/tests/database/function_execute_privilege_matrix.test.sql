-- Schema-wide EXECUTE boundary checks for public routines.
-- Catalog-only; run against disposable PostgreSQL in Database CI.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(4);

select ok(not exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  cross join lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) acl
  where n.nspname='public'
    and p.prokind in ('f','p')
    and acl.grantee=0
    and acl.privilege_type='EXECUTE'
), 'PUBLIC has no EXECUTE privilege on public functions or procedures');

select ok(not exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.prokind in ('f','p')
    and has_function_privilege('anon',p.oid,'EXECUTE')
), 'anon has no EXECUTE privilege on public functions or procedures');

select ok(not exists (
  select 1
  from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.prokind in ('f','p')
    and p.oid not in (
      'public.has_current_user_role(public.app_role)'::regprocedure,
      'public.record_worker_admin_event(text,uuid,text,jsonb)'::regprocedure,
      'public.admin_retry_quarantined_inspection(uuid,text)'::regprocedure,
      'public.admin_requeue_expired_inspection(uuid,text)'::regprocedure
    )
    and has_function_privilege('authenticated',p.oid,'EXECUTE')
), 'authenticated has no EXECUTE outside the explicit client RPC allowlist');

select ok((
  has_function_privilege('authenticated','public.has_current_user_role(public.app_role)'::regprocedure,'EXECUTE')
  and has_function_privilege('authenticated','public.record_worker_admin_event(text,uuid,text,jsonb)'::regprocedure,'EXECUTE')
  and has_function_privilege('authenticated','public.admin_retry_quarantined_inspection(uuid,text)'::regprocedure,'EXECUTE')
  and has_function_privilege('authenticated','public.admin_requeue_expired_inspection(uuid,text)'::regprocedure,'EXECUTE')
), 'all explicitly approved authenticated RPCs retain EXECUTE');

select * from finish();
rollback;
