begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions;
select plan(32);

-- RLS and data visibility baseline.
select ok((select relrowsecurity from pg_class where oid='public.launchpad_programs'::regclass),'programs have RLS');
select ok((select relrowsecurity from pg_class where oid='public.launchpad_milestones'::regclass),'milestones have RLS');
select ok((select relrowsecurity from pg_class where oid='public.launchpad_contributions'::regclass),'contributions have RLS');
select ok((select provolatile='s' from pg_proc where oid='public.launchpad_server_time()'::regprocedure),'database clock RPC is stable');
select ok(has_function_privilege('service_role','public.launchpad_server_time()','EXECUTE'),'service role can read database clock');
select is((select count(*)::integer from pg_policies where schemaname='public' and tablename in ('launchpad_programs','launchpad_milestones','launchpad_contributions') and cmd in ('INSERT','UPDATE','DELETE')),0,'no direct client write policies');
select ok(not exists(select 1 from pg_policies where schemaname='public' and tablename='launchpad_contributions' and 'anon'=any(roles)),'contribution evidence is not publicly readable');

-- SECURITY DEFINER is required because trusted server actions use the service role.
select ok((select prosecdef from pg_proc where oid='public.admin_save_launchpad_program(uuid,uuid,text,text,text,timestamptz,timestamptz)'::regprocedure),'program save RPC is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.admin_save_launchpad_milestone(uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,timestamptz)'::regprocedure),'milestone save RPC is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.admin_publish_launchpad_program(uuid,uuid)'::regprocedure),'program publish RPC is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.k4_submit_launchpad_contribution(uuid,uuid,text,text)'::regprocedure),'contribution RPC is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.admin_review_launchpad_contribution(uuid,uuid,text,text)'::regprocedure),'review RPC is SECURITY DEFINER');

-- Only the trusted service role may execute Launchpad write RPCs.
select ok(has_function_privilege('service_role','public.admin_save_launchpad_program(uuid,uuid,text,text,text,timestamptz,timestamptz)','EXECUTE'),'service role can save programs');
select ok(has_function_privilege('service_role','public.admin_save_launchpad_milestone(uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,timestamptz)','EXECUTE'),'service role can save milestones');
select ok(has_function_privilege('service_role','public.admin_publish_launchpad_program(uuid,uuid)','EXECUTE'),'service role can publish programs');
select ok(has_function_privilege('service_role','public.k4_submit_launchpad_contribution(uuid,uuid,text,text)','EXECUTE'),'service role can submit evidence');
select ok(has_function_privilege('service_role','public.admin_review_launchpad_contribution(uuid,uuid,text,text)','EXECUTE'),'service role can review evidence');

select ok(not has_function_privilege('anon','public.admin_save_launchpad_program(uuid,uuid,text,text,text,timestamptz,timestamptz)','EXECUTE'),'anon cannot save programs');
select ok(not has_function_privilege('anon','public.admin_save_launchpad_milestone(uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,timestamptz)','EXECUTE'),'anon cannot save milestones');
select ok(not has_function_privilege('anon','public.admin_publish_launchpad_program(uuid,uuid)','EXECUTE'),'anon cannot publish programs');
select ok(not has_function_privilege('anon','public.k4_submit_launchpad_contribution(uuid,uuid,text,text)','EXECUTE'),'anon cannot submit evidence');
select ok(not has_function_privilege('anon','public.admin_review_launchpad_contribution(uuid,uuid,text,text)','EXECUTE'),'anon cannot review evidence');

select ok(not has_function_privilege('authenticated','public.admin_save_launchpad_program(uuid,uuid,text,text,text,timestamptz,timestamptz)','EXECUTE'),'authenticated cannot save programs directly');
select ok(not has_function_privilege('authenticated','public.admin_save_launchpad_milestone(uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,timestamptz)','EXECUTE'),'authenticated cannot save milestones directly');
select ok(not has_function_privilege('authenticated','public.admin_publish_launchpad_program(uuid,uuid)','EXECUTE'),'authenticated cannot publish programs directly');
select ok(not has_function_privilege('authenticated','public.k4_submit_launchpad_contribution(uuid,uuid,text,text)','EXECUTE'),'authenticated cannot submit evidence directly');
select ok(not has_function_privilege('authenticated','public.admin_review_launchpad_contribution(uuid,uuid,text,text)','EXECUTE'),'authenticated cannot review evidence directly');

-- Defense in depth: even trusted RPC calls reject IDs without the required role.
select throws_ok($$select public.admin_save_launchpad_program('00000000-0000-0000-0000-000000000001'::uuid,null,'sample','Sample program','A sufficiently long program summary',now(),now()+interval '1 day')$$,'42501','admin_role_required','program save rejects non-admin identity');
select throws_ok($$select public.admin_save_launchpad_milestone('00000000-0000-0000-0000-000000000001'::uuid,null,null,'sample','Sample milestone','A sufficiently long description','A sufficiently long deliverable',null,now(),now()+interval '1 day')$$,'42501','admin_role_required','milestone save rejects non-admin identity');
select throws_ok($$select public.admin_publish_launchpad_program('00000000-0000-0000-0000-000000000001'::uuid,'00000000-0000-0000-0000-000000000002'::uuid)$$,'42501','admin_role_required','publish rejects non-admin identity');
select throws_ok($$select public.k4_submit_launchpad_contribution('00000000-0000-0000-0000-000000000001'::uuid,'00000000-0000-0000-0000-000000000002'::uuid,'https://example.com/evidence','A valid evidence note')$$,'42501','player_role_required','submission rejects non-player identity');
select throws_ok($$select public.admin_review_launchpad_contribution('00000000-0000-0000-0000-000000000001'::uuid,'00000000-0000-0000-0000-000000000002'::uuid,'accepted','Reviewed')$$,'42501','admin_role_required','review rejects non-admin identity');

select * from finish();
rollback;
