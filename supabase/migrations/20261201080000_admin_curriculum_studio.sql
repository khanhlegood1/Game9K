-- Admin-only curriculum authoring. Published paths are immutable; create a new draft for revisions.

create or replace function public.admin_save_learning_path(
 p_admin_id uuid,
 p_path_id uuid,
 p_slug text,
 p_title text,
 p_description text,
 p_topic text,
 p_level text,
 p_steps jsonb
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
 v_path_id uuid;
 v_item jsonb;
 v_game_id uuid;
 v_order integer := 0;
 v_step_title text;
 v_objective text;
 v_seconds integer;
begin
 if p_admin_id is null or not exists(
  select 1 from public.user_roles ur where ur.user_id=p_admin_id and ur.role='admin'
 ) then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>100 then
  raise exception 'invalid_slug' using errcode='22023';
 end if;
 if p_title is null or length(trim(p_title)) not between 3 and 120 then
  raise exception 'invalid_title' using errcode='22023';
 end if;
 if p_description is null or length(trim(p_description)) not between 10 and 2000 then
  raise exception 'invalid_description' using errcode='22023';
 end if;
 if p_topic is null or length(trim(p_topic)) not between 2 and 80 then
  raise exception 'invalid_topic' using errcode='22023';
 end if;
 if p_level not in ('beginner','intermediate','advanced','all-levels') then
  raise exception 'invalid_level' using errcode='22023';
 end if;
 if p_steps is null or jsonb_typeof(p_steps) is distinct from 'array' then
  raise exception 'steps_required' using errcode='22023';
 end if;
 if jsonb_array_length(p_steps) not between 1 and 30 then
  raise exception 'steps_required' using errcode='22023';
 end if;

 if p_path_id is null then
  insert into public.learning_paths(slug,title,description,topic,level,status,created_by)
  values(p_slug,trim(p_title),trim(p_description),trim(p_topic),p_level,'draft',p_admin_id)
  returning id into v_path_id;
 else
  select id into v_path_id from public.learning_paths
   where id=p_path_id and status='draft' for update;
  if v_path_id is null then raise exception 'draft_path_not_found' using errcode='55000'; end if;
  update public.learning_paths set slug=p_slug,title=trim(p_title),
   description=trim(p_description),topic=trim(p_topic),level=p_level,updated_at=now()
   where id=v_path_id;
  delete from public.learning_path_steps where path_id=v_path_id;
 end if;

 for v_item in select value from jsonb_array_elements(p_steps) loop
  v_order := v_order + 1;
  begin
   v_game_id := (v_item->>'game_id')::uuid;
   v_seconds := coalesce((v_item->>'minimum_active_seconds')::integer,60);
  exception when others then
   raise exception 'invalid_step_fields' using errcode='22023';
  end;
  v_step_title := trim(coalesce(v_item->>'title',''));
  v_objective := trim(coalesce(v_item->>'objective',''));
  if length(v_step_title) not between 3 and 120 or length(v_objective) not between 5 and 500
     or v_seconds not between 60 and 1800 then
   raise exception 'invalid_step_fields' using errcode='22023';
  end if;
  if not exists(select 1 from public.games g where g.id=v_game_id
    and g.status='published' and g.published_version_id is not null) then
   raise exception 'step_game_not_published' using errcode='22023';
  end if;
  insert into public.learning_path_steps(path_id,game_id,step_order,title,objective,minimum_active_seconds)
  values(v_path_id,v_game_id,v_order,v_step_title,v_objective,v_seconds);
 end loop;
 return v_path_id;
end;
$$;

create or replace function public.admin_publish_learning_path(p_admin_id uuid,p_path_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $$
declare v_count integer;
begin
 if p_admin_id is null or not exists(
  select 1 from public.user_roles ur where ur.user_id=p_admin_id and ur.role='admin'
 ) then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 perform 1 from public.learning_paths where id=p_path_id and status='draft' for update;
 if not found then raise exception 'draft_path_not_found' using errcode='55000'; end if;
 select count(*) into v_count from public.learning_path_steps s
 join public.games g on g.id=s.game_id
 where s.path_id=p_path_id and g.status='published' and g.published_version_id is not null;
 if v_count=0 or v_count<>(select count(*) from public.learning_path_steps where path_id=p_path_id) then
  raise exception 'all_steps_need_published_games' using errcode='55000';
 end if;
 update public.learning_paths set status='published',updated_at=now() where id=p_path_id;
end;
$$;

revoke all on function public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb) from public,anon,authenticated;
revoke all on function public.admin_publish_learning_path(uuid,uuid) from public,anon,authenticated;
grant execute on function public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb) to service_role;
grant execute on function public.admin_publish_learning_path(uuid,uuid) to service_role;

comment on function public.admin_save_learning_path(uuid,uuid,text,text,text,text,text,jsonb) is
 'Admin-only authoring of draft learning paths. Replaces draft steps atomically and only accepts currently published games.';
comment on function public.admin_publish_learning_path(uuid,uuid) is
 'Publishes a complete draft curriculum only when every step references a published game.';
