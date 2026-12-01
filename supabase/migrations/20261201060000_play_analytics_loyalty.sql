-- GAME9K Play Analytics & Loyalty Engine.
-- Client events never contain XP, actor IDs or timestamps.
create table public.play_sessions (
 id uuid primary key default gen_random_uuid(),
 player_id uuid not null references auth.users(id) on delete restrict,
 game_id uuid not null references public.games(id) on delete restrict,
 version_id uuid not null references public.game_versions(id) on delete restrict,
 started_at timestamptz not null default now(),
 last_heartbeat_at timestamptz not null default now(),
 heartbeat_count integer not null default 0 check (heartbeat_count between 0 and 60),
 ended_at timestamptz,
 active_seconds integer not null default 0 check (active_seconds between 0 and 1800),
 xp_awarded integer not null default 0 check (xp_awarded between 0 and 100),
 created_at timestamptz not null default now()
);
create index play_sessions_player_started_idx on public.play_sessions(player_id,started_at desc);
create index play_sessions_game_started_idx on public.play_sessions(game_id,started_at desc);

create table public.play_activity_events (
 id bigint generated always as identity primary key,
 session_id uuid not null references public.play_sessions(id) on delete restrict,
 player_id uuid not null references auth.users(id) on delete restrict,
 event_type text not null check (event_type in ('session_started','heartbeat','session_ended')),
 created_at timestamptz not null default now()
);
create index play_activity_events_session_idx on public.play_activity_events(session_id,created_at);

create table public.xp_ledger (
 id bigint generated always as identity primary key,
 player_id uuid not null references auth.users(id) on delete restrict,
 session_id uuid not null references public.play_sessions(id) on delete restrict,
 xp integer not null check (xp between 0 and 100),
 reason text not null check (reason in ('validated_play_time','quest_completion')),
 created_at timestamptz not null default now(),
 unique(session_id,reason)
);
create index xp_ledger_player_created_idx on public.xp_ledger(player_id,created_at desc);

create table public.daily_activity (
 player_id uuid not null references auth.users(id) on delete restrict,
 activity_date date not null,
 sessions_completed integer not null default 0 check (sessions_completed>=0),
 active_seconds integer not null default 0 check (active_seconds>=0),
 xp_earned integer not null default 0 check (xp_earned>=0),
 primary key(player_id,activity_date)
);
create table public.quest_definitions (
 id text primary key,
 title text not null,
 description text not null,
 target integer not null check(target>0),
 xp_reward integer not null check(xp_reward between 1 and 100),
 active boolean not null default true
);
insert into public.quest_definitions(id,title,description,target,xp_reward) values
 ('daily-play','First steps','Complete one eligible game session today.',1,10),
 ('daily-focus','Focused learner','Accumulate five validated active minutes today.',300,15)
 on conflict(id) do nothing;
create table public.daily_quest_progress (
 player_id uuid not null references auth.users(id) on delete restrict,
 quest_id text not null references public.quest_definitions(id) on delete restrict,
 activity_date date not null,
 progress integer not null default 0 check(progress>=0),
 completed_at timestamptz,
 reward_xp integer not null default 0 check(reward_xp between 0 and 100),
 primary key(player_id,quest_id,activity_date)
);
create table public.badge_definitions (
 id text primary key,
 title text not null,
 description text not null,
 threshold integer not null check(threshold>0)
);
insert into public.badge_definitions(id,title,description,threshold) values
 ('first-session','First Play','Complete your first eligible game session.',1),
 ('five-hours','Curious Mind','Accumulate five validated active hours.',18000)
 on conflict(id) do nothing;
create table public.user_badges (
 player_id uuid not null references auth.users(id) on delete restrict,
 badge_id text not null references public.badge_definitions(id) on delete restrict,
 awarded_at timestamptz not null default now(),
 primary key(player_id,badge_id)
);

alter table public.play_sessions enable row level security;
alter table public.play_activity_events enable row level security;
alter table public.xp_ledger enable row level security;
alter table public.daily_activity enable row level security;
alter table public.quest_definitions enable row level security;
alter table public.daily_quest_progress enable row level security;
alter table public.badge_definitions enable row level security;
alter table public.user_badges enable row level security;
-- No client policies: trusted server routes mediate access.

create or replace function public.start_game_play_session(p_player_id uuid,p_game_id uuid)
returns table(session_id uuid,version_id uuid)
language plpgsql security definer set search_path=''
as $$
declare v_version uuid; v_session uuid:=gen_random_uuid();
begin
 if p_player_id is null or p_game_id is null then raise exception 'invalid_session_request' using errcode='22023'; end if;
 if not exists(select 1 from public.user_roles ur where ur.user_id=p_player_id and ur.role='player') then raise exception 'player_role_required' using errcode='42501'; end if;
 select g.published_version_id into v_version
 from public.games g join public.game_versions gv on gv.id=g.published_version_id and gv.game_id=g.id
 where g.id=p_game_id and g.status='published' and gv.status='published' for share of g,gv;
 if v_version is null then raise exception 'game_not_playable' using errcode='55000'; end if;
 insert into public.play_sessions(id,player_id,game_id,version_id) values(v_session,p_player_id,p_game_id,v_version);
 insert into public.play_activity_events(session_id,player_id,event_type) values(v_session,p_player_id,'session_started');
 return query select v_session,v_version;
end;
$$;

create or replace function public.heartbeat_game_play_session(p_player_id uuid,p_session_id uuid)
returns timestamptz
language plpgsql security definer set search_path=''
as $$
declare v_session public.play_sessions%rowtype; v_now timestamptz:=now();
begin
 select * into v_session from public.play_sessions where id=p_session_id and player_id=p_player_id for update;
 if not found or v_session.ended_at is not null then raise exception 'session_unavailable' using errcode='55000'; end if;
 if v_session.heartbeat_count>=60 or v_now>=v_session.started_at+interval '30 minutes' then raise exception 'session_limit_reached' using errcode='55000'; end if;
 if v_now<v_session.last_heartbeat_at+interval '30 seconds' then raise exception 'heartbeat_too_soon' using errcode='22023'; end if;
 update public.play_sessions set heartbeat_count=heartbeat_count+1,last_heartbeat_at=v_now where id=p_session_id;
 insert into public.play_activity_events(session_id,player_id,event_type) values(p_session_id,p_player_id,'heartbeat');
 return v_now;
end;
$$;

create or replace function public.end_game_play_session(p_player_id uuid,p_session_id uuid)
returns table(active_seconds integer,xp_awarded integer,quest_rewards integer)
language plpgsql security definer set search_path=''
as $$
declare
 v_session public.play_sessions%rowtype; v_now timestamptz:=now();
 v_active integer; v_xp integer:=0; v_daily_xp integer:=0; v_quest_xp integer:=0;
 v_day date:=(now() at time zone 'utc')::date; v_total_sessions integer; v_total_active integer;
 v_q public.quest_definitions%rowtype; v_progress integer; v_reward integer;
begin
 select * into v_session from public.play_sessions where id=p_session_id and player_id=p_player_id for update;
 if not found or v_session.ended_at is not null then raise exception 'session_unavailable' using errcode='55000'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_player_id::text,91));
 v_active:=case when v_session.heartbeat_count<1 then 0 else least(1800,greatest(0,floor(extract(epoch from (least(v_now,v_session.started_at+interval '30 minutes')-v_session.started_at)))::integer),
                  least(1800,(v_session.heartbeat_count+1)*30)) end;
 if v_active>=60 and v_session.heartbeat_count>=1 then
  select coalesce(sum(xp),0) into v_daily_xp from public.xp_ledger
   where player_id=p_player_id and (created_at at time zone 'utc')::date=v_day;
  v_xp:=least(30,greatest(0,100-v_daily_xp),floor(v_active/60)::integer);
 end if;
 update public.play_sessions set ended_at=v_now,active_seconds=v_active,xp_awarded=v_xp where id=p_session_id;
 insert into public.play_activity_events(session_id,player_id,event_type) values(p_session_id,p_player_id,'session_ended');
 insert into public.daily_activity(player_id,activity_date,sessions_completed,active_seconds,xp_earned)
 values(p_player_id,v_day,case when v_active>=60 then 1 else 0 end,v_active,v_xp)
 on conflict(player_id,activity_date) do update set
 sessions_completed=public.daily_activity.sessions_completed+excluded.sessions_completed,
 active_seconds=public.daily_activity.active_seconds+excluded.active_seconds,
 xp_earned=public.daily_activity.xp_earned+excluded.xp_earned;
 if v_xp>0 then insert into public.xp_ledger(player_id,session_id,xp,reason) values(p_player_id,p_session_id,v_xp,'validated_play_time'); end if;
 for v_q in select * from public.quest_definitions where active loop
  v_progress:=case when v_q.id='daily-play' and v_active>=60 then 1 when v_q.id='daily-focus' then v_active else 0 end;
  insert into public.daily_quest_progress(player_id,quest_id,activity_date,progress)
  values(p_player_id,v_q.id,v_day,v_progress)
  on conflict(player_id,quest_id,activity_date) do update set progress=least(v_q.target,public.daily_quest_progress.progress+excluded.progress);
  update public.daily_quest_progress set completed_at=v_now
   where player_id=p_player_id and quest_id=v_q.id and activity_date=v_day and progress>=v_q.target and completed_at is null;
  if found then
   select coalesce(sum(xp),0) into v_daily_xp from public.xp_ledger
    where player_id=p_player_id and (created_at at time zone 'utc')::date=v_day;
   v_reward:=least(v_q.xp_reward,greatest(0,100-v_daily_xp-v_quest_xp));
   update public.daily_quest_progress set reward_xp=v_reward
    where player_id=p_player_id and quest_id=v_q.id and activity_date=v_day;
   v_quest_xp:=v_quest_xp+v_reward;
  end if;
 end loop;
 if v_quest_xp>0 then
  insert into public.xp_ledger(player_id,session_id,xp,reason) values(p_player_id,p_session_id,v_quest_xp,'quest_completion');
  update public.daily_activity set xp_earned=xp_earned+v_quest_xp where player_id=p_player_id and activity_date=v_day;
  update public.play_sessions set xp_awarded=xp_awarded+v_quest_xp where id=p_session_id;
 end if;
 select coalesce(sum(sessions_completed),0),coalesce(sum(active_seconds),0)
 into v_total_sessions,v_total_active from public.daily_activity where player_id=p_player_id;
 insert into public.user_badges(player_id,badge_id) select p_player_id,'first-session' where v_total_sessions>=1 on conflict do nothing;
 insert into public.user_badges(player_id,badge_id) select p_player_id,'five-hours' where v_total_active>=18000 on conflict do nothing;
 return query select v_active,v_xp+v_quest_xp,v_quest_xp;
end;
$$;

revoke all on function public.start_game_play_session(uuid,uuid) from public,anon,authenticated;
revoke all on function public.heartbeat_game_play_session(uuid,uuid) from public,anon,authenticated;
revoke all on function public.end_game_play_session(uuid,uuid) from public,anon,authenticated;
grant execute on function public.start_game_play_session(uuid,uuid) to service_role;
grant execute on function public.heartbeat_game_play_session(uuid,uuid) to service_role;
grant execute on function public.end_game_play_session(uuid,uuid) to service_role;
