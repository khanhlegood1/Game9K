-- GAME9K Playtest Arena: anonymous-to-peers A/B sessions and pairwise preference data.
-- Client access is intentionally mediated by authenticated server routes and service-role RPCs.

create table public.playtest_battles (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete restrict,
  version_a_id uuid not null,
  version_b_id uuid not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  constraint playtest_battles_distinct_versions check (version_a_id <> version_b_id),
  constraint playtest_battles_a_same_game foreign key (version_a_id, game_id)
    references public.game_versions(id, game_id) on delete restrict,
  constraint playtest_battles_b_same_game foreign key (version_b_id, game_id)
    references public.game_versions(id, game_id) on delete restrict
);

create unique index playtest_battles_open_pair_idx
  on public.playtest_battles(game_id, least(version_a_id, version_b_id), greatest(version_a_id, version_b_id))
  where status = 'open';
create index playtest_battles_discovery_idx
  on public.playtest_battles(status, created_at desc);

create table public.playtest_sessions (
  id uuid primary key default gen_random_uuid(),
  battle_id uuid not null references public.playtest_battles(id) on delete restrict,
  player_id uuid not null references auth.users(id) on delete restrict,
  left_version_id uuid not null references public.game_versions(id) on delete restrict,
  right_version_id uuid not null references public.game_versions(id) on delete restrict,
  left_started_at timestamptz,
  left_completed_at timestamptz,
  right_started_at timestamptz,
  right_completed_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint playtest_sessions_distinct_versions check (left_version_id <> right_version_id),
  unique (battle_id, player_id),
  unique (id, battle_id, player_id)
);

create table public.playtest_votes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique references public.playtest_sessions(id) on delete restrict,
  battle_id uuid not null references public.playtest_battles(id) on delete restrict,
  player_id uuid not null references auth.users(id) on delete restrict,
  choice text not null check (choice in ('left', 'right', 'tie', 'neither')),
  selected_version_id uuid references public.game_versions(id) on delete restrict,
  feedback text not null default '',
  created_at timestamptz not null default now(),
  unique (battle_id, player_id),
  constraint playtest_vote_selection check (
    (choice = 'left' and selected_version_id is not null)
    or (choice = 'right' and selected_version_id is not null)
    or (choice in ('tie', 'neither') and selected_version_id is null)
  )
);

create table public.playtest_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.playtest_sessions(id) on delete restrict,
  player_id uuid not null references auth.users(id) on delete restrict,
  event_type text not null check (event_type in ('phase_started', 'phase_completed')),
  side text not null check (side in ('left', 'right')),
  occurred_at timestamptz not null default now()
);

create index playtest_votes_battle_idx on public.playtest_votes(battle_id, created_at desc);
create index playtest_events_session_idx on public.playtest_events(session_id, occurred_at);

alter table public.playtest_battles enable row level security;
alter table public.playtest_sessions enable row level security;
alter table public.playtest_votes enable row level security;
alter table public.playtest_events enable row level security;
-- No direct client policies. Player identities and individual votes are private.

create or replace function public.create_playtest_battle(
  p_game_id uuid, p_version_a_id uuid, p_version_b_id uuid, p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.games%rowtype;
  v_a public.game_versions%rowtype;
  v_b public.game_versions%rowtype;
  v_id uuid := gen_random_uuid();
begin
  if p_actor_id is null or p_game_id is null or p_version_a_id is null
     or p_version_b_id is null or p_version_a_id = p_version_b_id then
    raise exception 'invalid_battle_request' using errcode = '22023';
  end if;
  if not exists (select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role in ('developer', 'admin')) then
    raise exception 'developer_role_required' using errcode = '42501';
  end if;
  select * into v_game from public.games g where g.id = p_game_id for update;
  if not found or (v_game.owner_id <> p_actor_id and not exists (
    select 1 from public.user_roles ur where ur.user_id = p_actor_id and ur.role = 'admin'
  )) then
    raise exception 'game_access_denied' using errcode = '42501';
  end if;
  if v_game.status = 'archived' then
    raise exception 'game_archived' using errcode = '55000';
  end if;
  select * into v_a from public.game_versions gv
    where gv.id = p_version_a_id and gv.game_id = p_game_id for update;
  select * into v_b from public.game_versions gv
    where gv.id = p_version_b_id and gv.game_id = p_game_id for update;
  if v_a.id is null or v_b.id is null
     or v_a.status not in ('preview_ready', 'approved', 'published', 'superseded')
     or v_b.status not in ('preview_ready', 'approved', 'published', 'superseded')
     or v_a.inspected_object_key is null or v_b.inspected_object_key is null then
    raise exception 'versions_not_playtestable' using errcode = '55000';
  end if;
  insert into public.playtest_battles(id, game_id, version_a_id, version_b_id, created_by)
  values (v_id, p_game_id, p_version_a_id, p_version_b_id, p_actor_id);
  return v_id;
end;
$$;

create or replace function public.start_playtest_session(p_battle_id uuid, p_player_id uuid)
returns table(session_id uuid, left_version_id uuid, right_version_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_battle public.playtest_battles%rowtype;
  v_game public.games%rowtype;
  v_session uuid := gen_random_uuid();
  v_left uuid;
  v_right uuid;
begin
  if p_player_id is null or p_battle_id is null then
    raise exception 'invalid_session_request' using errcode = '22023';
  end if;
  select * into v_battle from public.playtest_battles b
    where b.id = p_battle_id and b.status = 'open' for update;
  if not found then raise exception 'battle_not_open' using errcode = '55000'; end if;
  select * into v_game from public.games g where g.id = v_battle.game_id;
  if not found or v_game.owner_id = p_player_id then
    raise exception 'creator_cannot_vote_own_game' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_roles ur
    where ur.user_id = p_player_id and ur.role = 'player') then
    raise exception 'player_role_required' using errcode = '42501';
  end if;
  if exists (select 1 from public.playtest_sessions s
    where s.battle_id = p_battle_id and s.player_id = p_player_id) then
    raise exception 'already_participated' using errcode = '23505';
  end if;
  if random() < 0.5 then
    v_left := v_battle.version_a_id; v_right := v_battle.version_b_id;
  else
    v_left := v_battle.version_b_id; v_right := v_battle.version_a_id;
  end if;
  insert into public.playtest_sessions(id, battle_id, player_id, left_version_id, right_version_id)
  values (v_session, p_battle_id, p_player_id, v_left, v_right);
  return query select v_session, v_left, v_right;
end;
$$;

create or replace function public.record_playtest_phase(
  p_session_id uuid, p_player_id uuid, p_side text, p_action text
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.playtest_sessions%rowtype;
  v_now timestamptz := now();
  v_started timestamptz;
  v_completed timestamptz;
begin
  if p_session_id is null or p_player_id is null or p_side is null or p_action is null
     or p_side not in ('left', 'right') or p_action not in ('start', 'complete') then
    raise exception 'invalid_phase_event' using errcode = '22023';
  end if;
  select * into v_session from public.playtest_sessions s
    where s.id = p_session_id and s.player_id = p_player_id for update;
  if not found or v_session.completed_at is not null then
    raise exception 'session_unavailable' using errcode = '55000';
  end if;
  if not exists (select 1 from public.playtest_battles b where b.id = v_session.battle_id and b.status = 'open') then
    raise exception 'battle_closed' using errcode = '55000';
  end if;
  if p_side = 'left' then
    v_started := v_session.left_started_at; v_completed := v_session.left_completed_at;
  else
    v_started := v_session.right_started_at; v_completed := v_session.right_completed_at;
  end if;
  if p_action = 'start' then
    if v_started is not null or v_completed is not null then
      raise exception 'phase_already_started' using errcode = '23505';
    end if;
    if p_side = 'right' and v_session.left_completed_at is null then
      raise exception 'complete_left_phase_first' using errcode = '55000';
    end if;
    if p_side = 'left' and v_session.right_started_at is not null then
      raise exception 'left_phase_must_be_first' using errcode = '55000';
    end if;
    if p_side = 'left' then
      update public.playtest_sessions set left_started_at = v_now where id = p_session_id;
    else
      update public.playtest_sessions set right_started_at = v_now where id = p_session_id;
    end if;
    insert into public.playtest_events(session_id, player_id, event_type, side)
      values (p_session_id, p_player_id, 'phase_started', p_side);
    return v_now;
  end if;
  if v_started is null or v_completed is not null or v_now < v_started + interval '5 seconds' then
    raise exception 'phase_duration_too_short_or_invalid' using errcode = '55000';
  end if;
  if p_side = 'left' then
    update public.playtest_sessions set left_completed_at = v_now where id = p_session_id;
  else
    update public.playtest_sessions set right_completed_at = v_now where id = p_session_id;
  end if;
  insert into public.playtest_events(session_id, player_id, event_type, side)
    values (p_session_id, p_player_id, 'phase_completed', p_side);
  return v_now;
end;
$$;

create or replace function public.record_playtest_vote(
  p_session_id uuid, p_player_id uuid, p_choice text, p_feedback text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.playtest_sessions%rowtype;
  v_selected uuid;
  v_vote uuid := gen_random_uuid();
begin
  if p_session_id is null or p_player_id is null or p_choice is null
     or p_choice not in ('left', 'right', 'tie', 'neither')
     or char_length(coalesce(p_feedback, '')) > 2000 then
    raise exception 'invalid_vote' using errcode = '22023';
  end if;
  select * into v_session from public.playtest_sessions s
    where s.id = p_session_id and s.player_id = p_player_id for update;
  if not found or v_session.completed_at is not null
     or v_session.left_completed_at is null or v_session.right_completed_at is null then
    raise exception 'both_builds_must_be_played' using errcode = '55000';
  end if;
  if not exists (select 1 from public.playtest_battles b where b.id = v_session.battle_id and b.status = 'open') then
    raise exception 'battle_closed' using errcode = '55000';
  end if;
  if v_session.left_completed_at < v_session.left_started_at + interval '5 seconds'
     or v_session.right_completed_at < v_session.right_started_at + interval '5 seconds' then
    raise exception 'minimum_playtime_not_met' using errcode = '55000';
  end if;
  if p_choice = 'left' then v_selected := v_session.left_version_id;
  elsif p_choice = 'right' then v_selected := v_session.right_version_id;
  end if;
  insert into public.playtest_votes(id, session_id, battle_id, player_id, choice, selected_version_id, feedback)
  values (v_vote, p_session_id, v_session.battle_id, p_player_id, p_choice, v_selected, btrim(coalesce(p_feedback, '')));
  update public.playtest_sessions set completed_at = now() where id = p_session_id;
  return v_vote;
end;
$$;


create or replace function public.close_playtest_battle(p_battle_id uuid, p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_battle public.playtest_battles%rowtype;
  v_game public.games%rowtype;
begin
  if p_battle_id is null or p_actor_id is null then
    raise exception 'invalid_close_request' using errcode = '22023';
  end if;
  select * into v_battle from public.playtest_battles b where b.id = p_battle_id for update;
  if not found or v_battle.status <> 'open' then
    raise exception 'battle_not_open' using errcode = '55000';
  end if;
  select * into v_game from public.games g where g.id = v_battle.game_id;
  if not found or (v_game.owner_id <> p_actor_id and not exists (
    select 1 from public.user_roles ur where ur.user_id = p_actor_id and ur.role = 'admin'
  )) then
    raise exception 'game_access_denied' using errcode = '42501';
  end if;
  update public.playtest_battles set status = 'closed', closed_at = now() where id = p_battle_id;
end;
$function$;


create or replace function public.revoke_ineligible_arena_battles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status not in ('preview_ready', 'approved', 'published', 'superseded') then
    update public.playtest_battles
    set status = 'closed', closed_at = now()
    where status = 'open'
      and (version_a_id = new.id or version_b_id = new.id);
  end if;
  return new;
end;
$function$;

create trigger game_version_revoke_arena_battles
after update of status on public.game_versions
for each row
when (old.status is distinct from new.status)
execute function public.revoke_ineligible_arena_battles();

revoke all on function public.close_playtest_battle(uuid, uuid) from public, anon, authenticated;
grant execute on function public.close_playtest_battle(uuid, uuid) to service_role;

revoke all on function public.create_playtest_battle(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.start_playtest_session(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_playtest_phase(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.record_playtest_vote(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.create_playtest_battle(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.start_playtest_session(uuid, uuid) to service_role;
grant execute on function public.record_playtest_phase(uuid, uuid, text, text) to service_role;
grant execute on function public.record_playtest_vote(uuid, uuid, text, text) to service_role;
