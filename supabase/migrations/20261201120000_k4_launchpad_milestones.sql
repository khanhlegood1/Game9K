-- K4 LAUNCHPAD: milestone-based participation tied to immutable game versions.
-- This release tracks evidence and review status only; it does not custody funds or issue financial rewards.

create table public.launchpad_programs (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
 title text not null check(length(trim(title)) between 3 and 120),
 summary text not null check(length(trim(summary)) between 20 and 1200),
 status text not null default 'draft' check(status in ('draft','published','paused','completed','cancelled')),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(ends_at>starts_at and ends_at<=starts_at+interval '365 days')
);
create index launchpad_programs_discovery_idx on public.launchpad_programs(status,starts_at,ends_at);

create table public.launchpad_milestones (
 id uuid primary key default gen_random_uuid(),
 program_id uuid not null references public.launchpad_programs(id) on delete cascade,
 slug text not null check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
 title text not null check(length(trim(title)) between 3 and 120),
 description text not null check(length(trim(description)) between 10 and 1200),
 deliverables text not null check(length(trim(deliverables)) between 10 and 1200),
 game_version_id uuid not null references public.game_versions(id) on delete restrict,
 status text not null default 'draft' check(status in ('draft','open','closed','completed','cancelled')),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(program_id,slug),
 check(ends_at>starts_at and ends_at<=starts_at+interval '90 days')
);
create index launchpad_milestones_program_idx on public.launchpad_milestones(program_id,status,starts_at);
create index launchpad_milestones_version_idx on public.launchpad_milestones(game_version_id);

create table public.launchpad_contributions (
 id uuid primary key default gen_random_uuid(),
 milestone_id uuid not null references public.launchpad_milestones(id) on delete cascade,
 player_id uuid not null references auth.users(id) on delete restrict,
 evidence_url text not null check(evidence_url ~ '^https://[^[:space:]]+$' and length(evidence_url)<=2048),
 note text not null check(length(trim(note)) between 10 and 1200),
 status text not null default 'submitted' check(status in ('submitted','accepted','rejected')),
 submitted_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 review_note text not null default '',
 unique(milestone_id,player_id),
 check((status='submitted' and reviewed_at is null and reviewed_by is null) or (status in ('accepted','rejected') and reviewed_at is not null and reviewed_by is not null))
);
create index launchpad_contributions_milestone_idx on public.launchpad_contributions(milestone_id,status,submitted_at);
create index launchpad_contributions_player_idx on public.launchpad_contributions(player_id,submitted_at desc);

alter table public.launchpad_programs enable row level security;
alter table public.launchpad_milestones enable row level security;
alter table public.launchpad_contributions enable row level security;

create policy "Published Launchpad programs are public" on public.launchpad_programs
 for select to anon,authenticated using(status='published');
create policy "Visible milestones belong to published programs" on public.launchpad_milestones
 for select to anon,authenticated using(
  status in ('open','closed','completed')
  and exists(select 1 from public.launchpad_programs p where p.id=program_id and p.status='published')
 );
create policy "Players read own Launchpad contributions" on public.launchpad_contributions
 for select to authenticated using(player_id=auth.uid());
-- Accepted evidence remains private to its author and admins in this release.
-- All writes are performed by authenticated server actions and role-checked SECURITY DEFINER RPCs.

create or replace function public.launchpad_server_time()
returns timestamptz language sql stable security definer set search_path=''
as $$ select now(); $$;
revoke all on function public.launchpad_server_time() from public,anon,authenticated;
grant execute on function public.launchpad_server_time() to service_role;

create or replace function public.admin_save_launchpad_program(
 p_admin_id uuid,p_program_id uuid,p_slug text,p_title text,p_summary text,p_starts_at timestamptz,p_ends_at timestamptz
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>100
  or p_title is null or length(trim(p_title)) not between 3 and 120
  or p_summary is null or length(trim(p_summary)) not between 20 and 1200
  or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at
  or p_ends_at>p_starts_at+interval '365 days' then
  raise exception 'invalid_launchpad_program' using errcode='22023';
 end if;
 if p_program_id is null then
  insert into public.launchpad_programs(slug,title,summary,starts_at,ends_at,created_by)
  values(p_slug,trim(p_title),trim(p_summary),p_starts_at,p_ends_at,p_admin_id) returning id into v_id;
 else
  update public.launchpad_programs set slug=p_slug,title=trim(p_title),summary=trim(p_summary),
   starts_at=p_starts_at,ends_at=p_ends_at,updated_at=now()
  where id=p_program_id and created_by=p_admin_id and status='draft' returning id into v_id;
  if v_id is null then raise exception 'editable_launchpad_draft_not_found' using errcode='55000'; end if;
 end if;
 return v_id;
end; $$;

create or replace function public.admin_save_launchpad_milestone(
 p_admin_id uuid,p_milestone_id uuid,p_program_id uuid,p_slug text,p_title text,p_description text,
 p_deliverables text,p_game_version_id uuid,p_starts_at timestamptz,p_ends_at timestamptz
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_program_status text; v_program_starts timestamptz; v_program_ends timestamptz;
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>100
  or p_title is null or length(trim(p_title)) not between 3 and 120
  or p_description is null or length(trim(p_description)) not between 10 and 1200
  or p_deliverables is null or length(trim(p_deliverables)) not between 10 and 1200
  or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at
  or p_ends_at>p_starts_at+interval '90 days' then
  raise exception 'invalid_launchpad_milestone' using errcode='22023';
 end if;
 select status,starts_at,ends_at into v_program_status,v_program_starts,v_program_ends from public.launchpad_programs where id=p_program_id;
 if v_program_status is null or v_program_status not in ('draft','published') then
  raise exception 'launchpad_program_unavailable' using errcode='55000';
 end if;
 if p_starts_at<v_program_starts or p_ends_at>v_program_ends then
  raise exception 'milestone_outside_program_window' using errcode='22023';
 end if;
 if not exists(
  select 1 from public.game_versions v join public.games g on g.id=v.game_id
  where v.id=p_game_version_id and v.status in ('published','superseded')
   and g.status='published' and g.published_version_id is not null
 ) then raise exception 'published_game_version_required' using errcode='55000'; end if;
 if p_milestone_id is null then
  insert into public.launchpad_milestones(program_id,slug,title,description,deliverables,game_version_id,status,starts_at,ends_at,created_by)
  values(p_program_id,p_slug,trim(p_title),trim(p_description),trim(p_deliverables),p_game_version_id,
   case when v_program_status='published' then 'open' else 'draft' end,p_starts_at,p_ends_at,p_admin_id)
  returning id into v_id;
 else
  update public.launchpad_milestones set slug=p_slug,title=trim(p_title),description=trim(p_description),
   deliverables=trim(p_deliverables),game_version_id=p_game_version_id,starts_at=p_starts_at,ends_at=p_ends_at,updated_at=now()
  where id=p_milestone_id and program_id=p_program_id and status='draft' returning id into v_id;
  if v_id is null then raise exception 'editable_launchpad_milestone_not_found' using errcode='55000'; end if;
 end if;
 return v_id;
end; $$;

create or replace function public.admin_publish_launchpad_program(p_admin_id uuid,p_program_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 perform 1 from public.launchpad_programs where id=p_program_id and created_by=p_admin_id and status='draft' for update;
 if not found then raise exception 'draft_launchpad_program_not_found' using errcode='55000'; end if;
 if not exists(select 1 from public.launchpad_milestones where program_id=p_program_id) then
  raise exception 'launchpad_milestone_required' using errcode='55000';
 end if;
 update public.launchpad_programs set status='published',updated_at=now() where id=p_program_id;
 update public.launchpad_milestones set status='open',updated_at=now()
  where program_id=p_program_id and status='draft';
end; $$;

create or replace function public.k4_submit_launchpad_contribution(
 p_player_id uuid,p_milestone_id uuid,p_evidence_url text,p_note text
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then
  raise exception 'player_role_required' using errcode='42501';
 end if;
 if p_evidence_url is null or p_evidence_url !~ '^https://[^[:space:]]+$' or length(p_evidence_url)>2048
  or p_note is null or length(trim(p_note)) not between 10 and 1200 then
  raise exception 'invalid_launchpad_evidence' using errcode='22023';
 end if;
 if not exists(
  select 1 from public.launchpad_milestones m join public.launchpad_programs p on p.id=m.program_id
  where m.id=p_milestone_id and m.status='open' and p.status='published'
   and now() between m.starts_at and m.ends_at and now() between p.starts_at and p.ends_at
 ) then raise exception 'launchpad_milestone_not_open' using errcode='55000'; end if;
 insert into public.launchpad_contributions(milestone_id,player_id,evidence_url,note)
 values(p_milestone_id,p_player_id,p_evidence_url,trim(p_note)) returning id into v_id;
 return v_id;
end; $$;

create or replace function public.admin_review_launchpad_contribution(
 p_admin_id uuid,p_contribution_id uuid,p_decision text,p_review_note text
) returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_admin_id is null or not exists(select 1 from public.user_roles where user_id=p_admin_id and role='admin') then
  raise exception 'admin_role_required' using errcode='42501';
 end if;
 if p_decision is null or p_decision not in ('accepted','rejected') or coalesce(length(trim(p_review_note)),0)>500 then
  raise exception 'invalid_launchpad_review' using errcode='22023';
 end if;
 update public.launchpad_contributions set status=p_decision,reviewed_at=now(),reviewed_by=p_admin_id,
  review_note=coalesce(trim(p_review_note),'')
 where id=p_contribution_id and status='submitted';
 if not found then raise exception 'submitted_contribution_not_found' using errcode='55000'; end if;
end; $$;

revoke all on function public.admin_save_launchpad_program(uuid,uuid,text,text,text,timestamptz,timestamptz) from public,anon,authenticated;
revoke all on function public.admin_save_launchpad_milestone(uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,timestamptz) from public,anon,authenticated;
revoke all on function public.admin_publish_launchpad_program(uuid,uuid) from public,anon,authenticated;
revoke all on function public.k4_submit_launchpad_contribution(uuid,uuid,text,text) from public,anon,authenticated;
revoke all on function public.admin_review_launchpad_contribution(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.admin_save_launchpad_program(uuid,uuid,text,text,text,timestamptz,timestamptz) to service_role;
grant execute on function public.admin_save_launchpad_milestone(uuid,uuid,uuid,text,text,text,text,uuid,timestamptz,timestamptz) to service_role;
grant execute on function public.admin_publish_launchpad_program(uuid,uuid) to service_role;
grant execute on function public.k4_submit_launchpad_contribution(uuid,uuid,text,text) to service_role;
grant execute on function public.admin_review_launchpad_contribution(uuid,uuid,text,text) to service_role;

comment on table public.launchpad_milestones is 'Milestone scope is anchored to one immutable published/superseded game version.';
comment on table public.launchpad_contributions is 'Evidence submissions reviewed by admins; no financial custody, token distribution or automatic reward balance.';
