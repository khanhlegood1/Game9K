-- GAME9K review/release RPC privilege and policy regression tests.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'game_release_events'), 'release audit ledger has RLS enabled');
select ok(not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'game_release_events'), 'release audit ledger has no client policies');

select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'submit_game_version_for_review' and p.prosecdef), 'submission RPC is SECURITY DEFINER');
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'record_game_version_review' and p.prosecdef), 'review RPC is SECURITY DEFINER');
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'publish_game_version' and p.prosecdef), 'publish RPC is SECURITY DEFINER');
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'rollback_game_release' and p.prosecdef), 'rollback RPC is SECURITY DEFINER');

select ok(has_function_privilege('service_role', 'public.submit_game_version_for_review(uuid,uuid,text)', 'EXECUTE'), 'service role can submit versions');
select ok(has_function_privilege('service_role', 'public.record_game_version_review(uuid,uuid,text,text,text,jsonb)', 'EXECUTE'), 'service role can record review decisions');
select ok(has_function_privilege('service_role', 'public.publish_game_version(uuid,uuid)', 'EXECUTE'), 'service role can publish approved versions');
select ok(has_function_privilege('service_role', 'public.rollback_game_release(uuid,uuid,uuid)', 'EXECUTE'), 'service role can roll back releases');

select ok(not has_function_privilege('authenticated', 'public.submit_game_version_for_review(uuid,uuid,text)', 'EXECUTE'), 'authenticated clients cannot submit directly');
select ok(not has_function_privilege('authenticated', 'public.record_game_version_review(uuid,uuid,text,text,text,jsonb)', 'EXECUTE'), 'authenticated clients cannot write review decisions');
select ok(not has_function_privilege('authenticated', 'public.publish_game_version(uuid,uuid)', 'EXECUTE'), 'authenticated clients cannot publish directly');
select ok(not has_function_privilege('authenticated', 'public.rollback_game_release(uuid,uuid,uuid)', 'EXECUTE'), 'authenticated clients cannot roll back directly');

select ok((select pg_get_functiondef('public.submit_game_version_for_review(uuid,uuid,text)'::regprocedure) like '%preview_ready%'), 'submission requires an inspected preview-ready version');
select ok((select pg_get_functiondef('public.record_game_version_review(uuid,uuid,text,text,text,jsonb)'::regprocedure) like '%self_review_forbidden%'), 'review RPC prevents owner self-review');
select ok((select pg_get_functiondef('public.publish_game_version(uuid,uuid)'::regprocedure) like '%review_gates_incomplete%'), 'publish RPC requires all review gates');
select ok((select pg_get_functiondef('public.rollback_game_release(uuid,uuid,uuid)'::regprocedure) like '%rollback_target_unavailable%'), 'rollback RPC validates same-game superseded target');

select * from finish();
rollback;
