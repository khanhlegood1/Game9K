-- K2 KINSHIP: public learning circles and server-verified team challenges.
create table public.learning_circles (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug)<=100),
 title text not null check(length(trim(title)) between 3 and 100),
 description text not null check(length(trim(description)) between 10 and 1000),
 topic text not null check(length(trim(topic)) between 2 and 80),
 owner_id uuid not null references auth.users(id) on delete restrict,
 status text not null default 'active' check(status in ('active','archived')),
 max_members integer not null default 20 check(max_members between 2 and 50),
 created_at timestamptz not null default now()
);
create index learning_circles_discovery_idx on public.learning_circles(status,topic,created_at desc);
create table public.learning_circle_members (
 circle_id uuid not null references public.learning_circles(id) on delete cascade,
 player_id uuid not null references auth.users(id) on delete restrict,
 member_role text not null default 'member' check(member_role in ('owner','member')),
 joined_at timestamptz not null default now(),
 primary key(circle_id,player_id)
);
create index learning_circle_members_player_idx on public.learning_circle_members(player_id,joined_at desc);
create table public.learning_circle_challenges (
 id uuid primary key default gen_random_uuid(),
 circle_id uuid not null references public.learning_circles(id) on delete cascade,
 created_by uuid not null references auth.users(id) on delete restrict,
 title text not null check(length(trim(title)) between 3 and 100),
 description text not null check(length(trim(description)) between 10 and 500),
 target_completed_steps integer not null check(target_completed_steps between 1 and 1000),
 starts_at timestamptz not null default now(),
 ends_at timestamptz not null,
 status text not null default 'active' check(status in ('active','completed','cancelled')),
 created_at timestamptz not null default now(),
 check(ends_at>starts_at and ends_at<=starts_at+interval '30 days')
);
create index learning_circle_challenges_active_idx on public.learning_circle_challenges(circle_id,status,ends_at);
create table public.learning_circle_challenge_progress (
 challenge_id uuid not null references public.learning_circle_challenges(id) on delete cascade,
 player_id uuid not null references auth.users(id) on delete restrict,
 completed_steps integer not null default 0 check(completed_steps between 0 and 1000),
 updated_at timestamptz not null default now(),
 primary key(challenge_id,player_id)
);
create index learning_circle_challenge_progress_player_idx on public.learning_circle_challenge_progress(player_id,challenge_id);

alter table public.learning_circles enable row level security;
alter table public.learning_circle_members enable row level security;
alter table public.learning_circle_challenges enable row level security;
alter table public.learning_circle_challenge_progress enable row level security;
create policy "Active learning circles are public" on public.learning_circles for select to anon,authenticated using(status='active');
create policy "Players read own circle memberships" on public.learning_circle_members for select to authenticated using(player_id=auth.uid());
create policy "Active circle challenges are public" on public.learning_circle_challenges for select to authenticated using(status in ('active','completed') and exists(select 1 from public.learning_circles c where c.id=circle_id and c.status='active'));
create policy "Circle members read challenge progress" on public.learning_circle_challenge_progress for select to authenticated using(exists(select 1 from public.learning_circle_challenges ch join public.learning_circle_members m on m.circle_id=ch.circle_id where ch.id=challenge_id and m.player_id=auth.uid()));

create or replace function public.create_learning_circle(p_player_id uuid,p_slug text,p_title text,p_description text,p_topic text,p_max_members integer)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid:=gen_random_uuid();
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 if p_slug is null or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>100 or p_title is null or length(trim(p_title)) not between 3 and 100 or p_description is null or length(trim(p_description)) not between 10 and 1000 or p_topic is null or length(trim(p_topic)) not between 2 and 80 or p_max_members not between 2 and 50 then raise exception 'invalid_learning_circle' using errcode='22023'; end if;
 insert into public.learning_circles(id,slug,title,description,topic,owner_id,max_members) values(v_id,p_slug,trim(p_title),trim(p_description),trim(p_topic),p_player_id,p_max_members);
 insert into public.learning_circle_members(circle_id,player_id,member_role) values(v_id,p_player_id,'owner');
 return v_id;
end; $$;

create or replace function public.join_learning_circle(p_player_id uuid,p_circle_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_circle public.learning_circles%rowtype; v_count integer;
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 select * into v_circle from public.learning_circles where id=p_circle_id and status='active' for update;
 if not found then raise exception 'circle_unavailable' using errcode='55000'; end if;
 if exists(select 1 from public.learning_circle_members where circle_id=p_circle_id and player_id=p_player_id) then raise exception 'already_circle_member' using errcode='23505'; end if;
 select count(*) into v_count from public.learning_circle_members where circle_id=p_circle_id;
 if v_count>=v_circle.max_members then raise exception 'circle_full' using errcode='55000'; end if;
 insert into public.learning_circle_members(circle_id,player_id) values(p_circle_id,p_player_id);
end; $$;

create or replace function public.leave_learning_circle(p_player_id uuid,p_circle_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
begin
 if p_player_id is null or not exists(select 1 from public.user_roles where user_id=p_player_id and role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 if exists(select 1 from public.learning_circle_members where circle_id=p_circle_id and player_id=p_player_id and member_role='owner') then raise exception 'circle_owner_cannot_leave' using errcode='55000'; end if;
 delete from public.learning_circle_members where circle_id=p_circle_id and player_id=p_player_id;
 if not found then raise exception 'circle_membership_not_found' using errcode='55000'; end if;
end; $$;

create or replace function public.create_learning_circle_challenge(p_player_id uuid,p_circle_id uuid,p_title text,p_description text,p_target_completed_steps integer,p_starts_at timestamptz,p_ends_at timestamptz)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid:=gen_random_uuid();
begin
 if p_player_id is null or not exists(select 1 from public.learning_circle_members where circle_id=p_circle_id and player_id=p_player_id and member_role='owner') then raise exception 'circle_owner_required' using errcode='42501'; end if;
 if p_title is null or length(trim(p_title)) not between 3 and 100 or p_description is null or length(trim(p_description)) not between 10 and 500 or p_target_completed_steps not between 1 and 1000 or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at or p_ends_at>p_starts_at+interval '30 days' then raise exception 'invalid_circle_challenge' using errcode='22023'; end if;
 if not exists(select 1 from public.learning_circles where id=p_circle_id and status='active') then raise exception 'circle_unavailable' using errcode='55000'; end if;
 insert into public.learning_circle_challenges(id,circle_id,created_by,title,description,target_completed_steps,starts_at,ends_at) values(v_id,p_circle_id,p_player_id,trim(p_title),trim(p_description),p_target_completed_steps,p_starts_at,p_ends_at);
 return v_id;
end; $$;

create or replace function public.record_learning_circle_challenge_progress()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_challenge record;
begin
 for v_challenge in select ch.id,ch.target_completed_steps from public.learning_circle_challenges ch join public.learning_circle_members m on m.circle_id=ch.circle_id and m.player_id=new.player_id where ch.status='active' and new.completed_at>=ch.starts_at and new.completed_at<=ch.ends_at
 loop
  insert into public.learning_circle_challenge_progress(challenge_id,player_id,completed_steps) values(v_challenge.id,new.player_id,1)
  on conflict(challenge_id,player_id) do update set completed_steps=least(1000,public.learning_circle_challenge_progress.completed_steps+1),updated_at=now();
  update public.learning_circle_challenges ch set status='completed' where ch.id=v_challenge.id and ch.status='active' and (select coalesce(sum(p.completed_steps),0) from public.learning_circle_challenge_progress p where p.challenge_id=ch.id)>=v_challenge.target_completed_steps;
 end loop;
 return new;
end; $$;
create trigger learning_circle_challenge_progress_after_step after insert on public.learning_step_completions for each row execute function public.record_learning_circle_challenge_progress();

revoke all on function public.create_learning_circle(uuid,text,text,text,text,integer) from public,anon,authenticated;
revoke all on function public.join_learning_circle(uuid,uuid) from public,anon,authenticated;
revoke all on function public.leave_learning_circle(uuid,uuid) from public,anon,authenticated;
revoke all on function public.create_learning_circle_challenge(uuid,uuid,text,text,integer,timestamptz,timestamptz) from public,anon,authenticated;
revoke all on function public.record_learning_circle_challenge_progress() from public,anon,authenticated;
grant execute on function public.create_learning_circle(uuid,text,text,text,text,integer) to service_role;
grant execute on function public.join_learning_circle(uuid,uuid) to service_role;
grant execute on function public.leave_learning_circle(uuid,uuid) to service_role;
grant execute on function public.create_learning_circle_challenge(uuid,uuid,text,text,integer,timestamptz,timestamptz) to service_role;
comment on table public.learning_circles is 'K2 KINSHIP public study circles with bounded membership.';
comment on table public.learning_circle_challenges is 'Team challenges progress only from server-verified learning step completions.';
comment on table public.learning_circle_challenge_progress is 'Per-member contributions derived by database trigger; clients cannot write progress.';
