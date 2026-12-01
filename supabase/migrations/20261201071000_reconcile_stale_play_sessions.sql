-- Close abandoned play sessions without crediting time after the final heartbeat.
-- Sessions with no heartbeat or no heartbeat for 2 minutes are eligible for reconciliation.

create or replace function public.end_game_play_session(p_player_id uuid,p_session_id uuid)
returns table(active_seconds integer,xp_awarded integer,quest_rewards integer)
language plpgsql security definer set search_path=''
as $$
declare
 v_session public.play_sessions%rowtype; v_now timestamptz:=now();
 v_final_interval integer:=0;
 v_active integer; v_xp integer:=0; v_daily_xp integer:=0; v_quest_xp integer:=0;
 v_day date:=(now() at time zone 'utc')::date; v_total_sessions integer; v_total_active integer;
 v_q public.quest_definitions%rowtype; v_progress integer; v_reward integer;
begin
 select * into v_session from public.play_sessions where id=p_session_id and player_id=p_player_id for update;
 if not found or v_session.ended_at is not null then raise exception 'session_unavailable' using errcode='55000'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_player_id::text,91));
 -- A user-triggered end may credit a short final interval, but never a delayed/idle gap.
 if v_session.heartbeat_count>0
    and v_now<=v_session.last_heartbeat_at+interval '45 seconds' then
  v_final_interval:=least(45,greatest(0,floor(extract(epoch from
   (least(v_now,v_session.started_at+interval '30 minutes')-v_session.last_heartbeat_at)))::integer));
 end if;
 v_active:=least(1800,v_session.active_seconds+v_final_interval);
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

create or replace function public.expire_stale_game_play_sessions(p_batch_size integer default 100)
returns integer
language plpgsql security definer set search_path=''
as $$
declare
 v_now timestamptz:=now();
 v_limit integer:=greatest(1,least(coalesce(p_batch_size,100),500));
 v_session record;
 v_closed integer:=0;
begin
 for v_session in
  select ps.id,ps.player_id
  from public.play_sessions ps
  where ps.ended_at is null
    and ps.last_heartbeat_at<=v_now-interval '2 minutes'
  order by ps.last_heartbeat_at asc,ps.id asc
  limit v_limit
  for update skip locked
 loop
  perform public.end_game_play_session(v_session.player_id,v_session.id);
  v_closed:=v_closed+1;
 end loop;
 return v_closed;
end;
$$;

revoke all on function public.expire_stale_game_play_sessions(integer) from public,anon,authenticated;
grant execute on function public.expire_stale_game_play_sessions(integer) to service_role;

comment on function public.expire_stale_game_play_sessions(integer) is
 'Closes up to 500 play sessions with no heartbeat for at least two minutes. Does not credit a final idle interval.';
