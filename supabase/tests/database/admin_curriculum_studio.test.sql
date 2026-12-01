begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(12);

select ok((select prosecdef from pg_proc where oid='public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb)'::regprocedure),'draft authoring RPC is SECURITY DEFINER');
select ok((select prosecdef from pg_proc where oid='public.admin_publish_learning_path(uuid,uuid)'::regprocedure),'publish RPC is SECURITY DEFINER');
select ok(has_function_privilege('service_role','public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb)','EXECUTE'),'service role can execute draft authoring RPC');
select ok(has_function_privilege('service_role','public.admin_publish_learning_path(uuid,uuid)','EXECUTE'),'service role can execute publish RPC');
select ok(not has_function_privilege('authenticated','public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb)','EXECUTE'),'authenticated clients cannot execute draft authoring RPC');
select ok(not has_function_privilege('authenticated','public.admin_publish_learning_path(uuid,uuid)','EXECUTE'),'authenticated clients cannot execute publish RPC');
select ok(pg_get_functiondef('public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb)'::regprocedure) like '%ur.role=''admin''%','draft authoring verifies admin role');
select ok(pg_get_functiondef('public.admin_publish_learning_path(uuid,uuid)'::regprocedure) like '%ur.role=''admin''%','publishing verifies admin role');
select ok(pg_get_functiondef('public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb)'::regprocedure) like '%g.status=''published''%','draft steps require published games');
select ok(pg_get_functiondef('public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb)'::regprocedure) like '%delete from public.learning_path_steps%','draft save replaces its ordered steps');
select ok(pg_get_functiondef('public.admin_publish_learning_path(uuid,uuid)'::regprocedure) like '%all_steps_need_published_games%','publish validates every linked game');
select ok(pg_get_functiondef('public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb)'::regprocedure) like '%status=''draft'' for update%','only locked draft paths can be edited');

select * from finish();
rollback;
