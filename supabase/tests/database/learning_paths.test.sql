begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(17);

select ok((select relrowsecurity from pg_class where oid='public.learning_paths'::regclass),'learning paths have RLS');
select ok((select relrowsecurity from pg_class where oid='public.learning_path_steps'::regclass),'learning path steps have RLS');
select ok((select relrowsecurity from pg_class where oid='public.learning_path_enrollments'::regclass),'learning enrollments have RLS');
select ok((select relrowsecurity from pg_class where oid='public.learning_step_completions'::regclass),'learning completions have RLS');
select ok(exists(select 1 from pg_policies where schemaname='public' and tablename='learning_paths' and policyname='Published learning paths are public'),'published paths have public read policy');
select ok(exists(select 1 from pg_policies where schemaname='public' and tablename='learning_path_steps' and policyname='Steps in published learning paths are public'),'published steps have public read policy');
select ok(exists(select 1 from pg_policies where schemaname='public' and tablename='learning_path_enrollments' and policyname='Players read own learning enrollments'),'enrollment read policy is owner scoped');
select ok(exists(select 1 from pg_policies where schemaname='public' and tablename='learning_step_completions' and policyname='Players read own learning step completions'),'completion read policy is owner scoped');
select is((select count(*)::integer from pg_policies where schemaname='public' and tablename in ('learning_paths','learning_path_steps','learning_path_enrollments','learning_step_completions') and cmd in ('INSERT','UPDATE','DELETE')),0,'learning tables expose no direct client write policies');

select ok((select prosecdef from pg_proc where oid='public.enroll_learning_path(uuid,uuid)'::regprocedure),'enrollment RPC is SECURITY DEFINER');
select ok(has_function_privilege('service_role','public.enroll_learning_path(uuid,uuid)','EXECUTE'),'service role can enroll players');
select ok(not has_function_privilege('authenticated','public.enroll_learning_path(uuid,uuid)','EXECUTE'),'authenticated clients cannot call enrollment RPC directly');
select ok((select prosecdef from pg_proc where oid='public.record_learning_step_completions()'::regprocedure),'completion trigger function is SECURITY DEFINER');
select ok(exists(select 1 from pg_trigger where tgname='learning_path_progress_after_session_end' and not tgisinternal),'session-end trigger is installed');
select ok(pg_get_functiondef('public.record_learning_step_completions()'::regprocedure) like '%new.active_seconds>=s.minimum_active_seconds%','step threshold uses server-derived active seconds');
select ok(pg_get_functiondef('public.record_learning_step_completions()'::regprocedure) like '%e.player_id=new.player_id%','completion requires matching enrolled player');
select ok(exists(select 1 from pg_constraint where conrelid='public.learning_step_completions'::regclass and contype='u' and pg_get_constraintdef(oid) like '%enrollment_id, step_id%'),'a step completes once per enrollment');

select * from finish();
rollback;
