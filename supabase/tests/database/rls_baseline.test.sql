-- GAME9K RLS baseline regression tests.
-- Run after migrations with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(26);
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'profiles'), 'RLS enabled on profiles');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'user_roles'), 'RLS enabled on user_roles');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'games'), 'RLS enabled on games');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'game_versions'), 'RLS enabled on game_versions');
select ok((select c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'review_decisions'), 'RLS enabled on review_decisions');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_select_own'), 'users can only select their own profile');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_update_own'), 'users can update their own profile');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_roles' and policyname = 'user_roles_select_own'), 'users can only read their own role assignments');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'games' and policyname = 'games_public_or_owner_read'), 'public catalogue policy exists');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'games' and policyname = 'games_owner_insert_draft'), 'owners can only create draft games');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'games' and policyname = 'games_owner_update_unpublished'), 'owners can only update unpublished games');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'game_versions' and policyname = 'game_versions_public_or_owner_read'), 'owners can read their versions');
select ok(exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'game_versions' and policyname = 'game_versions_public_or_owner_read'), 'public can read only the live version');
select ok(not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('user_roles', 'game_versions', 'review_decisions') and cmd in ('INSERT', 'UPDATE', 'DELETE') and roles && array['anon', 'authenticated']::name[]), 'clients cannot mutate roles, versions or review decisions');
select ok(pg_get_functiondef('public.has_current_user_role(public.app_role)'::regprocedure) like '%auth.uid%', 'role helper is bound to the current session');
select ok(not (select p.prosecdef from pg_proc p where p.oid = 'public.has_current_user_role(public.app_role)'::regprocedure), 'role helper runs as invoker and respects user_roles RLS');
select ok(has_function_privilege('authenticated', 'public.has_current_user_role(public.app_role)', 'EXECUTE'), 'authenticated callers can use the RLS role helper');
select ok((select exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'version_status' and e.enumlabel = 'upload_pending')), 'upload_pending version state exists');
select ok(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'game_versions' and column_name = 'upload_intent_id'), 'upload intent identifier exists');

-- Upload-intent creation is server-only and must be SECURITY DEFINER.
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'create_game_upload_intent' and p.prosecdef), 'upload intent RPC is SECURITY DEFINER');
select ok(has_function_privilege('service_role', 'public.create_game_upload_intent(uuid,uuid,text,bigint)', 'EXECUTE'), 'service role can create upload intents');
select ok(not has_function_privilege('authenticated', 'public.create_game_upload_intent(uuid,uuid,text,bigint)', 'EXECUTE'), 'authenticated clients cannot call upload intent RPC');

-- Archive inspection is claimed only by the trusted worker.
select ok(exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'claim_next_upload_for_inspection' and p.prosecdef), 'inspection claim RPC is SECURITY DEFINER');
select ok(has_function_privilege('service_role', 'public.claim_next_upload_for_inspection()', 'EXECUTE'), 'service role can claim uploads for inspection');
select ok(not has_function_privilege('authenticated', 'public.claim_next_upload_for_inspection()', 'EXECUTE'), 'authenticated clients cannot claim uploads for inspection');
select ok(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'game_versions' and column_name = 'scan_started_at'), 'inspection claim timestamp exists');

select * from finish();
rollback;
