-- K3 KREATE: learner portfolios and structured peer feedback.
create table public.creator_projects (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
 title text not null check(length(trim(title)) between 3 and 120),
 summary text not null check(length(trim(summary)) between 20 and 1200),
 project_url text not null check(project_url ~ '^https://[^[:space:]]+$' and length(project_url)<=2048),
 repository_url text check(repository_url is null or (repository_url ~ '^https://[^[:space:]]+$' and length(repository_url)<=2048)),
 objective_id uuid not null references public.knowledge_nodes(id) on delete restrict,
 circle_id uuid references public.learning_circles(id) on delete set null,
 feedback_enabled boolean not null default true,
 status text not null default 'draft' check(status in ('draft','published','archived')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 published_at timestamptz,
 constraint creator_projects_published_time check((status='published' and published_at is not null) or status<>'published')
);
create index creator_projects_owner_idx on public.creator_projects(owner_id,updated_at desc);
create index creator_projects_discovery_idx on public.creator_projects(status,published_at desc);
create index creator_projects_objective_idx on public.creator_projects(objective_id,status);
create table public.creator_project_feedback (
 id uuid primary key default gen_random_uuid(),
 project_id uuid not null references public.creator_projects(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 feedback_type text not null check(feedback_type in ('helpful','question','suggestion')),
 content text not null check(length(trim(content)) between 10 and 1000),
 created_at timestamptz not null default now(),
 unique(project_id,author_id)
);
create index creator_project_feedback_project_idx on public.creator_project_feedback(project_id,created_at desc);
alter table public.creator_projects enable row level security;
alter table public.creator_project_feedback enable row level security;
create policy "Published creator projects are public" on public.creator_projects for select to anon,authenticated using(status='published');
create policy "Owners read own creator projects" on public.creator_projects for select to authenticated using(owner_id=auth.uid());
create policy "Feedback on published projects is public" on public.creator_project_feedback for select to anon,authenticated using(exists(select 1 from public.creator_projects p where p.id=project_id and p.status='published' and p.feedback_enabled=true));
-- No direct client write policies. All mutations are authenticated in server actions and validated again in RPCs.

create or replace function public.k3_save_creator_project(
 p_player_id uuid,p_project_id uuid,p_slug text,p_title text,p_summary text,p_project_url text,
 p_repository_url text,p_objective_id uuid,p_circle_id uuid,p_feedback_enabled boolean
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_owner uuid;
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>100
  or p_title is null or length(trim(p_title)) not between 3 and 120
  or p_summary is null or length(trim(p_summary)) not between 20 and 1200
  or p_project_url is null or p_project_url !~ '^https://[^[:space:]]+$' or length(p_project_url)>2048
  or (p_repository_url is not null and (p_repository_url !~ '^https://[^[:space:]]+$' or length(p_repository_url)>2048))
  or p_objective_id is null or p_feedback_enabled is null then raise exception 'invalid_creator_project' using errcode='22023'; end if;
 if not exists(select 1 from public.knowledge_nodes where id=p_objective_id and node_type='objective' and status='published') then raise exception 'published_objective_required' using errcode='55000'; end if;
 if p_circle_id is not null and not exists(select 1 from public.learning_circle_members where circle_id=p_circle_id and player_id=p_player_id) then raise exception 'circle_membership_required' using errcode='42501'; end if;
 if p_project_id is null then
  insert into public.creator_projects(owner_id,slug,title,summary,project_url,repository_url,objective_id,circle_id,feedback_enabled)
  values(p_player_id,p_slug,trim(p_title),trim(p_summary),p_project_url,p_repository_url,p_objective_id,p_circle_id,p_feedback_enabled) returning id into v_id;
 else
  select owner_id into v_owner from public.creator_projects where id=p_project_id and status='draft' for update;
  if v_owner is distinct from p_player_id then raise exception 'editable_draft_not_found' using errcode='42501'; end if;
  update public.creator_projects set slug=p_slug,title=trim(p_title),summary=trim(p_summary),project_url=p_project_url,
   repository_url=p_repository_url,objective_id=p_objective_id,circle_id=p_circle_id,feedback_enabled=p_feedback_enabled,updated_at=now()
   where id=p_project_id returning id into v_id;
 end if;
 return v_id;
end; $$;

create or replace function public.k3_publish_creator_project(p_player_id uuid,p_project_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 update public.creator_projects set status='published',published_at=now(),updated_at=now()
 where id=p_project_id and owner_id=p_player_id and status='draft'
 and exists(select 1 from public.knowledge_nodes n where n.id=objective_id and n.node_type='objective' and n.status='published');
 if not found then raise exception 'publishable_draft_not_found' using errcode='55000'; end if;
end; $$;

create or replace function public.k3_archive_creator_project(p_player_id uuid,p_project_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 update public.creator_projects set status='archived',updated_at=now()
 where id=p_project_id and owner_id=p_player_id and status in ('draft','published');
 if not found then raise exception 'owned_project_not_found' using errcode='55000'; end if;
end; $$;

create or replace function public.k3_submit_project_feedback(p_player_id uuid,p_project_id uuid,p_feedback_type text,p_content text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 if p_feedback_type not in ('helpful','question','suggestion') or p_content is null or length(trim(p_content)) not between 10 and 1000 then raise exception 'invalid_project_feedback' using errcode='22023'; end if;
 if not exists(select 1 from public.creator_projects where id=p_project_id and status='published' and feedback_enabled=true and owner_id<>p_player_id) then raise exception 'feedback_unavailable' using errcode='55000'; end if;
 insert into public.creator_project_feedback(project_id,author_id,feedback_type,content)
 values(p_project_id,p_player_id,p_feedback_type,trim(p_content)) returning id into v_id;
 return v_id;
end; $$;

revoke all on function public.k3_save_creator_project(uuid,uuid,text,text,text,text,text,uuid,uuid,boolean) from public,anon,authenticated;
revoke all on function public.k3_publish_creator_project(uuid,uuid) from public,anon,authenticated;
revoke all on function public.k3_archive_creator_project(uuid,uuid) from public,anon,authenticated;
revoke all on function public.k3_submit_project_feedback(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.k3_save_creator_project(uuid,uuid,text,text,text,text,text,uuid,uuid,boolean) to service_role;
grant execute on function public.k3_publish_creator_project(uuid,uuid) to service_role;
grant execute on function public.k3_archive_creator_project(uuid,uuid) to service_role;
grant execute on function public.k3_submit_project_feedback(uuid,uuid,text,text) to service_role;
comment on table public.creator_projects is 'K3 learner/creator portfolio projects mapped to a published measurable K1 objective.';
comment on table public.creator_project_feedback is 'Structured, one-per-player peer feedback; no direct messaging or unmoderated comments.';