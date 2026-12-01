-- GAME9K Playtest Arena security and data-integrity regression tests.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(27);

select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'playtest_battles'), 'battle table has RLS enabled');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'playtest_sessions'), 'session table has RLS enabled');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'playtest_votes'), 'vote table has RLS enabled');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'playtest_events'), 'event table has RLS enabled');
select ok(not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('playtest_battles','playtest_sessions','playtest_votes','playtest_events')), 'Arena tables expose no direct client policies');
select ok(exists (select 1 from pg_trigger where tgname = 'game_version_revoke_arena_battles' and not tgisinternal), 'ineligible build status automatically closes its Arena battles');
select ok(pg_get_functiondef('public.revoke_ineligible_arena_battles()'::regprocedure) like '%closed%', 'status trigger revokes open battle access');

select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'create_playtest_battle' and p.prosecdef), 'battle creation is SECURITY DEFINER');
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'start_playtest_session' and p.prosecdef), 'session creation is SECURITY DEFINER');
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'record_playtest_phase' and p.prosecdef), 'phase tracking is SECURITY DEFINER');
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'record_playtest_vote' and p.prosecdef), 'vote recording is SECURITY DEFINER');
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'close_playtest_battle' and p.prosecdef), 'battle closure is SECURITY DEFINER');

select ok(has_function_privilege('service_role', 'public.create_playtest_battle(uuid,uuid,uuid,uuid)', 'EXECUTE'), 'service role can create battles');
select ok(has_function_privilege('service_role', 'public.start_playtest_session(uuid,uuid)', 'EXECUTE'), 'service role can start sessions');
select ok(has_function_privilege('service_role', 'public.record_playtest_phase(uuid,uuid,text,text)', 'EXECUTE'), 'service role can record phases');
select ok(has_function_privilege('service_role', 'public.record_playtest_vote(uuid,uuid,text,text)', 'EXECUTE'), 'service role can record votes');
select ok(has_function_privilege('service_role', 'public.close_playtest_battle(uuid,uuid)', 'EXECUTE'), 'service role can close battles');

select ok(not has_function_privilege('authenticated', 'public.create_playtest_battle(uuid,uuid,uuid,uuid)', 'EXECUTE'), 'authenticated clients cannot create battles directly');
select ok(not has_function_privilege('authenticated', 'public.start_playtest_session(uuid,uuid)', 'EXECUTE'), 'authenticated clients cannot create sessions directly');
select ok(not has_function_privilege('authenticated', 'public.record_playtest_phase(uuid,uuid,text,text)', 'EXECUTE'), 'authenticated clients cannot write phase events directly');
select ok(not has_function_privilege('authenticated', 'public.record_playtest_vote(uuid,uuid,text,text)', 'EXECUTE'), 'authenticated clients cannot record votes directly');
select ok(not has_function_privilege('authenticated', 'public.close_playtest_battle(uuid,uuid)', 'EXECUTE'), 'authenticated clients cannot close battles directly');

select ok(pg_get_functiondef('public.start_playtest_session(uuid,uuid)'::regprocedure) like '%random()%', 'left/right presentation is randomized');
select ok(pg_get_functiondef('public.record_playtest_phase(uuid,uuid,text,text)'::regprocedure) like '%5 seconds%', 'server enforces minimum phase playtime');
select ok(pg_get_functiondef('public.record_playtest_vote(uuid,uuid,text,text)'::regprocedure) like '%both_builds_must_be_played%', 'vote requires both builds to be completed');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.playtest_sessions'::regclass and contype = 'u' and pg_get_constraintdef(oid) like '%battle_id, player_id%'), 'one session per player per battle is enforced');
select ok(exists (select 1 from pg_constraint where conrelid = 'public.playtest_votes'::regclass and contype = 'u' and pg_get_constraintdef(oid) like '%battle_id, player_id%'), 'one vote per player per battle is enforced');

select * from finish();
rollback;
