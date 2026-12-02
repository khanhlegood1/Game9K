-- Upload quota enforces per-account hourly and concurrent pending limits.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(9);

select ok((select p.prosecdef from pg_proc p
  where p.oid = 'public.consume_game_upload_quota(uuid)'::regprocedure),
  'quota RPC is SECURITY DEFINER');
select ok(has_function_privilege('service_role',
  'public.consume_game_upload_quota(uuid)', 'EXECUTE'),
  'service role can consume upload quota');
select ok(not has_function_privilege('authenticated',
  'public.consume_game_upload_quota(uuid)', 'EXECUTE'),
  'authenticated clients cannot consume upload quota directly');
select ok((select c.relrowsecurity from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='game_upload_rate_events'),
  'rate event ledger has RLS enabled');
select ok(not exists (select 1 from pg_policies
  where schemaname='public' and tablename='game_upload_rate_events'),
  'rate event ledger has no client policies');

insert into auth.users(id, raw_user_meta_data)
values ('47000000-0000-0000-0000-000000000001', '{"display_name":"Quota test"}');

create temporary table first_quota as
select * from public.consume_game_upload_quota('47000000-0000-0000-0000-000000000001');
select is((select allowed from first_quota), true,
  'first upload intent is allowed');

insert into public.game_upload_rate_events(owner_id, created_at)
select '47000000-0000-0000-0000-000000000001', now() - interval '10 minutes'
from generate_series(1, 9);

create temporary table hourly_quota as
select * from public.consume_game_upload_quota('47000000-0000-0000-0000-000000000001');
select is((select allowed from hourly_quota), false,
  'tenth prior event blocks another upload request');
select is((select reason from hourly_quota), 'hourly_upload_limit',
  'hourly quota returns a stable reason code');

select * from finish();
rollback;
