-- GAME9K Learning Paths & Curriculum Engine.
-- A completed step means validated participation time, not demonstrated mastery.

create table public.learning_paths (
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 title text not null check (length(trim(title)) between 3 and 120),
 description text not null check (length(trim(description)) between 10 and 2000),
 topic text not null check (length(trim(topic)) between 2 and 80),
 level text not null check (level in ('beginner','intermediate','advanced','all-levels')),
 status text not null default 'draft' check (status in ('draft','published','archived')),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index learning_paths_public_idx on public.learning_paths(status,topic,level);

create table public.learning_path_steps (
 id uuid primary key default gen_random_uuid(),
 path_id uuid not null references public.learning_paths(id) on delete cascade,
 game_id uuid not null references public.games(id) on delete restrict,
 step_order integer not null check (step_order between 1 and 100),
 title text not null check (length(trim(title)) between 3 and 120),
 objective text not null check (length(trim(objective)) between 5 and 500),
 minimum_active_seconds integer not null default 60 check (minimum_active_seconds between 60 and 1800),
 created_at timestamptz not null default now(),
 unique(path_id,step_order),
 unique(path_id,game_id),
 unique(id,path_id)
);
create index learning_path_steps_path_idx on public.learning_path_steps(path_id,step_order);
create index learning_path_steps_game_idx on public.learning_path_steps(game_id);

create table public.learning_path_enrollments (
 id uuid primary key default gen_random_uuid(),
 path_id uuid not null references public.learning_paths(id) on delete restrict,
 player_id uuid not null references auth.users(id) on delete restrict,
 status text not null default 'active' check (status in ('active','completed')),
 enrolled_at timestamptz not null default now(),
 completed_at timestamptz,
 unique(path_id,player_id),
 unique(id,path_id),
 check ((status='active' and completed_at is null) or (status='completed' and completed_at is not null))
);
create index learning_path_enrollments_player_idx on public.learning_path_enrollments(player_id,enrolled_at desc);
create index learning_path_enrollments_path_idx on public.learning_path_enrollments(path_id,status);

create table public.learning_step_completions (
 id uuid primary key default gen_random_uuid(),
 enrollment_id uuid not null,
 path_id uuid not null,
 step_id uuid not null,
 player_id uuid not null references auth.users(id) on delete restrict,
 game_id uuid not null references public.games(id) on delete restrict,
 play_session_id uuid not null references public.play_sessions(id) on delete restrict,
 active_seconds integer not null check (active_seconds between 60 and 1800),
 completed_at timestamptz not null default now(),
 foreign key(enrollment_id,path_id) references public.learning_path_enrollments(id,path_id) on delete restrict,
 foreign key(step_id,path_id) references public.learning_path_steps(id,path_id) on delete restrict,
 unique(enrollment_id,step_id),
 unique(play_session_id,path_id)
);
create index learning_step_completions_player_idx on public.learning_step_completions(player_id,completed_at desc);
create index learning_step_completions_enrollment_idx on public.learning_step_completions(enrollment_id);

alter table public.learning_paths enable row level security;
alter table public.learning_path_steps enable row level security;
alter table public.learning_path_enrollments enable row level security;
alter table public.learning_step_completions enable row level security;

create policy "Published learning paths are public"
 on public.learning_paths for select to anon,authenticated using (status='published');
create policy "Steps in published learning paths are public"
 on public.learning_path_steps for select to anon,authenticated
 using (exists(select 1 from public.learning_paths p where p.id=path_id and p.status='published'));
create policy "Players read own learning enrollments"
 on public.learning_path_enrollments for select to authenticated using (player_id=auth.uid());
create policy "Players read own learning step completions"
 on public.learning_step_completions for select to authenticated using (player_id=auth.uid());
-- No direct client insert/update/delete policies. Trusted server routes and triggers own writes.

create or replace function public.enroll_learning_path(p_player_id uuid,p_path_id uuid)
returns uuid
language plpgsql security definer set search_path=''
as $$
declare v_enrollment uuid;
begin
 if p_player_id is null or p_path_id is null then raise exception 'invalid_enrollment_request' using errcode='22023'; end if;
 if not exists(select 1 from public.user_roles ur where ur.user_id=p_player_id and ur.role='player') then
  raise exception 'player_role_required' using errcode='42501';
 end if;
 if not exists(select 1 from public.learning_paths p where p.id=p_path_id and p.status='published')
    or not exists(select 1 from public.learning_path_steps s where s.path_id=p_path_id) then
  raise exception 'learning_path_unavailable' using errcode='55000';
 end if;
 insert into public.learning_path_enrollments(path_id,player_id)
 values(p_path_id,p_player_id)
 on conflict(path_id,player_id) do update set path_id=excluded.path_id
 returning id into v_enrollment;
 return v_enrollment;
end;
$$;
revoke all on function public.enroll_learning_path(uuid,uuid) from public,anon,authenticated;
grant execute on function public.enroll_learning_path(uuid,uuid) to service_role;

create or replace function public.record_learning_step_completions()
returns trigger
language plpgsql security definer set search_path=''
as $$
begin
 if old.ended_at is null and new.ended_at is not null and new.active_seconds>=60 then
  insert into public.learning_step_completions(
   enrollment_id,path_id,step_id,player_id,game_id,play_session_id,active_seconds
  )
  select e.id,e.path_id,s.id,new.player_id,new.game_id,new.id,new.active_seconds
  from public.learning_path_enrollments e
  join public.learning_paths p on p.id=e.path_id and p.status='published'
  join public.learning_path_steps s on s.path_id=e.path_id and s.game_id=new.game_id
  where e.player_id=new.player_id and e.status='active'
    and new.active_seconds>=s.minimum_active_seconds
  on conflict(enrollment_id,step_id) do nothing;

  update public.learning_path_enrollments e
  set status='completed',completed_at=now()
  where e.player_id=new.player_id and e.status='active'
    and exists(select 1 from public.learning_paths p where p.id=e.path_id and p.status='published')
    and not exists(
     select 1 from public.learning_path_steps s
     where s.path_id=e.path_id
       and not exists(
        select 1 from public.learning_step_completions c
        where c.enrollment_id=e.id and c.step_id=s.id
       )
    )
    and exists(select 1 from public.learning_path_steps s where s.path_id=e.path_id);
 end if;
 return new;
end;
$$;
revoke all on function public.record_learning_step_completions() from public,anon,authenticated;
create trigger learning_path_progress_after_session_end
 after update of ended_at on public.play_sessions
 for each row execute function public.record_learning_step_completions();

comment on table public.learning_step_completions is
 'Server-derived participation completion. It records validated active play time and does not assert educational mastery.';
comment on column public.learning_path_steps.minimum_active_seconds is
 'Minimum server-validated active seconds in a published game session required to complete this curriculum step.';
