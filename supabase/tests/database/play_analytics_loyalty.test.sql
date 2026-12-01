-- GAME9K Play Analytics & Loyalty security and integrity checks.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(28);

select ok((select relrowsecurity from pg_class where oid='public.play_sessions'::regclass),'play sessions have RLS');
select ok((select relrowsecurity from pg_class where oid='public.play_activity_events'::regclass),'play events have RLS');
select ok((select relrowsecurity from pg_class where oid='public.xp_ledger'::regclass),'XP ledger has RLS');
select ok((select relrowsecurity from pg_class where oid='public.daily_activity'::regclass),'daily activity has RLS');
select ok((select relrowsecurity from pg_class where oid='public.quest_definitions'::regclass),'quest definitions have RLS');
select ok((select relrowsecurity from pg_class where oid='public.daily_quest_progress'::regclass),'quest progress has RLS');
select ok((select relrowsecurity from pg_class where oid='public.badge_definitions'::regclass),'badge definitions have RLS');
select ok((select relrowsecurity from pg_class where oid='public.user_badges'::regclass),'user badges have RLS');
select ok(not exists(select 1 from pg_policies where schemaname='public' and tablename in ('play_sessions','play_activity_events','xp_ledger','daily_activity','quest_definitions','daily_quest_progress','badge_definitions','user_badges')),'loyalty tables have no direct client policies');

select ok((select prosecdef from pg_proc where oid='public.start_game_play_session(uuid,uuid)'::regprocedure),'session start is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.heartbeat_game_play_session(uuid,uuid)'::regprocedure),'heartbeat is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.end_game_play_session(uuid,uuid)'::regprocedure),'session end is SECURITY DEFINER');
select ok(has_function_privilege('service_role','public.start_game_play_session(uuid,uuid)','EXECUTE'),'service role can start play sessions');
select ok(has_function_privilege('service_role','public.heartbeat_game_play_session(uuid,uuid)','EXECUTE'),'service role can record heartbeats');
select ok(has_function_privilege('service_role','public.end_game_play_session(uuid,uuid)','EXECUTE'),'service role can end play sessions');
select ok(not has_function_privilege('authenticated','public.start_game_play_session(uuid,uuid)','EXECUTE'),'authenticated clients cannot call start RPC directly');
select ok(not has_function_privilege('authenticated','public.heartbeat_game_play_session(uuid,uuid)','EXECUTE'),'authenticated clients cannot call heartbeat RPC directly');
select ok(not has_function_privilege('authenticated','public.end_game_play_session(uuid,uuid)','EXECUTE'),'authenticated clients cannot call end RPC directly');

select ok(pg_get_functiondef('public.end_game_play_session(uuid,uuid)'::regprocedure) like '%pg_advisory_xact_lock%','daily XP cap updates are serialized per player');
select ok(pg_get_functiondef('public.heartbeat_game_play_session(uuid,uuid)'::regprocedure) like '%30 seconds%','heartbeat interval is server-enforced');
select ok(pg_get_functiondef('public.heartbeat_game_play_session(uuid,uuid)'::regprocedure) like '%30 minutes%','session maximum duration is server-enforced');
select ok(pg_get_functiondef('public.heartbeat_game_play_session(uuid,uuid)'::regprocedure) like '%least(45,%' and pg_get_functiondef('public.heartbeat_game_play_session(uuid,uuid)'::regprocedure) like '%active_seconds=least(1800,active_seconds+v_interval_seconds)%','each heartbeat interval credits at most 45 seconds');
select ok(pg_get_functiondef('public.end_game_play_session(uuid,uuid)'::regprocedure) like '%v_session.active_seconds+v_final_interval%' and pg_get_functiondef('public.end_game_play_session(uuid,uuid)'::regprocedure) like '%least(45,%','session end credits at most 45 seconds after the last heartbeat');
select ok(pg_get_functiondef('public.end_game_play_session(uuid,uuid)'::regprocedure) like '%if v_session.heartbeat_count>0 then%','session without a heartbeat receives no active-time credit');
select ok(pg_get_functiondef('public.end_game_play_session(uuid,uuid)'::regprocedure) like '%100-v_daily_xp%','daily XP ceiling is enforced by server logic');
select is((select count(*)::integer from public.quest_definitions where id in ('daily-play','daily-focus')),2,'two daily quests are seeded');
select is((select count(*)::integer from public.badge_definitions where id in ('first-session','five-hours')),2,'starter badges are seeded');
select ok(exists(select 1 from pg_constraint where conrelid='public.xp_ledger'::regclass and contype='u' and pg_get_constraintdef(oid) like '%session_id, reason%'),'XP ledger is idempotent per session and reward type');

select * from finish();
rollback;
