-- K1 KNOW: governed knowledge taxonomy and explicit game/curriculum mappings.
create table public.knowledge_nodes (
 id uuid primary key default gen_random_uuid(),
 parent_id uuid references public.knowledge_nodes(id) on delete restrict,
 node_type text not null check (node_type in ('domain','concept','skill','objective')),
 slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
 title text not null check (length(trim(title)) between 3 and 120),
 description text not null check (length(trim(description)) between 10 and 1200),
 level text not null default 'all-levels' check (level in ('beginner','intermediate','advanced','all-levels')),
 measurable_criteria text,
 status text not null default 'draft' check (status in ('draft','published','archived')),
 sort_order integer not null default 0 check (sort_order between 0 and 10000),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check ((node_type='objective' and measurable_criteria is not null and length(trim(measurable_criteria)) between 5 and 500)
     or (node_type<>'objective' and measurable_criteria is null))
);
create index knowledge_nodes_tree_idx on public.knowledge_nodes(parent_id,status,sort_order);
create index knowledge_nodes_type_idx on public.knowledge_nodes(node_type,status,level);

create or replace function public.validate_knowledge_node_parent()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_parent_type text; v_expected text;
begin
 if new.node_type='domain' then
  if new.parent_id is not null then raise exception 'domain_must_be_root' using errcode='22023'; end if;
 else
  if new.parent_id is null then raise exception 'knowledge_parent_required' using errcode='22023'; end if;
  select node_type into v_parent_type from public.knowledge_nodes where id=new.parent_id;
  v_expected := case new.node_type when 'concept' then 'domain' when 'skill' then 'concept' when 'objective' then 'skill' end;
  if v_parent_type is distinct from v_expected then raise exception 'invalid_knowledge_parent_type' using errcode='22023'; end if;
  if tg_op='UPDATE' and new.parent_id=new.id then raise exception 'knowledge_cycle' using errcode='22023'; end if;
 end if;
 return new;
end;
$$;
create trigger knowledge_node_parent_guard before insert or update of parent_id,node_type on public.knowledge_nodes
for each row execute function public.validate_knowledge_node_parent();

create table public.game_knowledge_mappings (
 game_id uuid not null references public.games(id) on delete cascade,
 node_id uuid not null references public.knowledge_nodes(id) on delete restrict,
 mapping_strength smallint not null default 3 check (mapping_strength between 1 and 5),
 evidence_note text not null check (length(trim(evidence_note)) between 5 and 500),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 primary key(game_id,node_id)
);
create index game_knowledge_mappings_node_idx on public.game_knowledge_mappings(node_id,game_id);

create table public.learning_step_knowledge_mappings (
 step_id uuid not null references public.learning_path_steps(id) on delete cascade,
 node_id uuid not null references public.knowledge_nodes(id) on delete restrict,
 relation text not null default 'primary' check (relation in ('primary','supporting')),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 primary key(step_id,node_id)
);
create index learning_step_knowledge_node_idx on public.learning_step_knowledge_mappings(node_id,step_id);

alter table public.knowledge_nodes enable row level security;
alter table public.game_knowledge_mappings enable row level security;
alter table public.learning_step_knowledge_mappings enable row level security;
create policy "Published knowledge nodes are public" on public.knowledge_nodes
 for select to anon,authenticated using (status='published');
create policy "Published game knowledge mappings are public" on public.game_knowledge_mappings
 for select to anon,authenticated using (
  exists(select 1 from public.games g where g.id=game_id and g.status='published' and g.published_version_id is not null)
  and exists(select 1 from public.knowledge_nodes n where n.id=node_id and n.status='published')
 );
create policy "Published learning step knowledge mappings are public" on public.learning_step_knowledge_mappings
 for select to anon,authenticated using (
  exists(select 1 from public.learning_path_steps s join public.learning_paths p on p.id=s.path_id
   where s.id=step_id and p.status='published')
  and exists(select 1 from public.knowledge_nodes n where n.id=node_id and n.status='published')
 );
-- No direct client write policies. All writes pass through admin-verified service-role RPCs.

create or replace function public.admin_save_knowledge_node(
 p_admin_id uuid,p_node_id uuid,p_parent_id uuid,p_node_type text,p_slug text,p_title text,
 p_description text,p_level text,p_measurable_criteria text,p_sort_order integer
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 if p_node_type not in ('domain','concept','skill','objective') or p_slug is null
  or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>100 then
  raise exception 'invalid_knowledge_node' using errcode='22023';
 end if;
 if p_title is null or length(trim(p_title)) not between 3 and 120
  or p_description is null or length(trim(p_description)) not between 10 and 1200
  or p_level not in ('beginner','intermediate','advanced','all-levels')
  or coalesce(p_sort_order,-1) not between 0 and 10000 then
  raise exception 'invalid_knowledge_node' using errcode='22023';
 end if;
 if p_node_type='objective' then
  if p_measurable_criteria is null or length(trim(p_measurable_criteria)) not between 5 and 500 then
   raise exception 'objective_criteria_required' using errcode='22023';
  end if;
 elsif p_measurable_criteria is not null and length(trim(p_measurable_criteria))>0 then
  raise exception 'criteria_only_for_objectives' using errcode='22023';
 end if;
 if p_node_id is null then
  insert into public.knowledge_nodes(parent_id,node_type,slug,title,description,level,measurable_criteria,sort_order,created_by)
  values(p_parent_id,p_node_type,p_slug,trim(p_title),trim(p_description),p_level,
   case when p_node_type='objective' then trim(p_measurable_criteria) else null end,p_sort_order,p_admin_id)
  returning id into v_id;
 else
  select id into v_id from public.knowledge_nodes where id=p_node_id and status='draft' for update;
  if v_id is null then raise exception 'draft_knowledge_node_not_found' using errcode='55000'; end if;
  update public.knowledge_nodes set parent_id=p_parent_id,node_type=p_node_type,slug=p_slug,
   title=trim(p_title),description=trim(p_description),level=p_level,
   measurable_criteria=case when p_node_type='objective' then trim(p_measurable_criteria) else null end,
   sort_order=p_sort_order,updated_at=now() where id=v_id;
 end if;
 return v_id;
end;
$$;

create or replace function public.admin_publish_knowledge_node(p_admin_id uuid,p_node_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_node public.knowledge_nodes%rowtype;
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 select * into v_node from public.knowledge_nodes where id=p_node_id and status='draft' for update;
 if not found then raise exception 'draft_knowledge_node_not_found' using errcode='55000'; end if;
 if v_node.node_type<>'domain' and not exists(
  select 1 from public.knowledge_nodes p where p.id=v_node.parent_id and p.status='published'
 ) then raise exception 'published_parent_required' using errcode='55000'; end if;
 update public.knowledge_nodes set status='published',updated_at=now() where id=p_node_id;
end;
$$;

create or replace function public.admin_map_game_knowledge(
 p_admin_id uuid,p_game_id uuid,p_node_id uuid,p_mapping_strength integer,p_evidence_note text
) returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 if not exists(select 1 from public.games where id=p_game_id and status='published' and published_version_id is not null) then
  raise exception 'published_game_required' using errcode='55000';
 end if;
 if not exists(select 1 from public.knowledge_nodes where id=p_node_id and node_type='objective' and status='published') then
  raise exception 'published_objective_required' using errcode='55000';
 end if;
 if p_mapping_strength not between 1 and 5 or p_evidence_note is null or length(trim(p_evidence_note)) not between 5 and 500 then
  raise exception 'invalid_mapping' using errcode='22023';
 end if;
 insert into public.game_knowledge_mappings(game_id,node_id,mapping_strength,evidence_note,created_by)
 values(p_game_id,p_node_id,p_mapping_strength,trim(p_evidence_note),p_admin_id)
 on conflict(game_id,node_id) do update set mapping_strength=excluded.mapping_strength,evidence_note=excluded.evidence_note,created_by=excluded.created_by;
end;
$$;

create or replace function public.admin_map_learning_step_knowledge(
 p_admin_id uuid,p_step_id uuid,p_node_id uuid,p_relation text
) returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 if not exists(select 1 from public.learning_path_steps s join public.learning_paths p on p.id=s.path_id
  where s.id=p_step_id and p.status='draft') then raise exception 'draft_learning_step_required' using errcode='55000'; end if;
 if not exists(select 1 from public.knowledge_nodes where id=p_node_id and node_type='objective' and status='published') then
  raise exception 'published_objective_required' using errcode='55000';
 end if;
 if p_relation not in ('primary','supporting') then raise exception 'invalid_mapping_relation' using errcode='22023'; end if;
 insert into public.learning_step_knowledge_mappings(step_id,node_id,relation,created_by)
 values(p_step_id,p_node_id,p_relation,p_admin_id)
 on conflict(step_id,node_id) do update set relation=excluded.relation,created_by=excluded.created_by;
end;
$$;

revoke all on function public.validate_knowledge_node_parent() from public,anon,authenticated;
revoke all on function public.admin_save_knowledge_node(uuid,uuid,uuid,text,text,text,text,text,text,integer) from public,anon,authenticated;
revoke all on function public.admin_publish_knowledge_node(uuid,uuid) from public,anon,authenticated;
revoke all on function public.admin_map_game_knowledge(uuid,uuid,uuid,integer,text) from public,anon,authenticated;
revoke all on function public.admin_map_learning_step_knowledge(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.admin_save_knowledge_node(uuid,uuid,uuid,text,text,text,text,text,text,integer) to service_role;
grant execute on function public.admin_publish_knowledge_node(uuid,uuid) to service_role;
grant execute on function public.admin_map_game_knowledge(uuid,uuid,uuid,integer,text) to service_role;
grant execute on function public.admin_map_learning_step_knowledge(uuid,uuid,uuid,text) to service_role;

comment on table public.knowledge_nodes is 'K1 KNOW taxonomy: domain -> concept -> skill -> measurable objective. Published nodes are immutable.';
comment on table public.game_knowledge_mappings is 'Admin-curated evidence-backed mapping between a published game and published learning objectives.';
comment on table public.learning_step_knowledge_mappings is 'Maps draft curriculum steps to published measurable objectives; published paths are immutable.';
