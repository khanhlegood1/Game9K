-- Upload quota enforces per-account hourly and concurrent pending limits.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(10);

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

insert into auth.users(id, raw_user_meta_data)
values ('47000000-0000-0000-0000-000000000002', '{"display_name":"Pending quota test"}');

insert into public.games(id, owner_id, slug, title, status)
values ('48000000-0000-0000-0000-000000000001',
  '47000000-0000-0000-0000-000000000002',
  'quota-pending-game', 'Quota Pending Game', 'draft');
insert into public.game_versions(
  game_id, version_number, status, original_object_key, upload_expires_at
)
select '48000000-0000-0000-0000-000000000001', n, 'upload_pending',
  'quarantine/quota/' || n::text || '.zip', now() + interval '10 minutes'
from generate_series(1, 5) n;

create temporary table pending_quota as
select * from public.consume_game_upload_quota('47000000-0000-0000-0000-000000000002');
select is((select allowed from pending_quota), false,
  'five unexpired pending uploads block another upload intent');
select is((select reason from pending_quota), 'pending_upload_limit',
  'pending quota returns a stable reason code');

select * from finish();
rollback;
