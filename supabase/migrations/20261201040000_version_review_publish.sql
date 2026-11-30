-- Existing published games may accept new immutable versions without
-- taking the current live version offline.
create or replace function public.create_game_upload_intent(
  p_game_id uuid,
  p_owner_id uuid,
  p_original_filename text,
  p_expected_size_bytes bigint
)
returns table (
  version_id uuid,
  version_number integer,
  object_key text,
  upload_intent_id uuid,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.games%rowtype;
  v_version_id uuid := gen_random_uuid();
  v_version_number integer;
  v_expires_at timestamptz := now() + interval '15 minutes';
  v_object_key text;
begin
  if p_original_filename is null
    or char_length(p_original_filename) not between 5 and 255
    or p_original_filename !~* '\\.zip$'
    or p_expected_size_bytes not between 1 and 104857600 then
    raise exception 'invalid_upload_metadata' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_game_id::text, 0));
  select * into v_game
  from public.games g
  where g.id = p_game_id and g.owner_id = p_owner_id
    and g.status in ('draft', 'rejected', 'published')
  for update;

  if not found then
    raise exception 'game_not_uploadable' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_owner_id and ur.role in ('developer', 'admin')
  ) then
    raise exception 'developer_role_required' using errcode = '42501';
  end if;

  select coalesce(max(gv.version_number), 0) + 1 into v_version_number
  from public.game_versions gv where gv.game_id = p_game_id;

  v_object_key := 'quarantine/' || p_game_id::text || '/' || v_version_id::text || '.zip';

  return query
  insert into public.game_versions (
    id, game_id, version_number, status, original_object_key,
    original_filename, upload_expected_size_bytes, upload_expires_at
  )
  values (
    v_version_id, p_game_id, v_version_number, 'upload_pending', v_object_key,
    p_original_filename, p_expected_size_bytes, v_expires_at
  )
  returning id, game_versions.version_number, game_versions.original_object_key,
    game_versions.upload_intent_id, game_versions.upload_expires_at;
end;
$$;

revoke all on function public.create_game_upload_intent(uuid, uuid, text, bigint) from public, anon, authenticated;
grant execute on function public.create_game_upload_intent(uuid, uuid, text, bigint) to service_role;

-- GAME9K human review, controlled publication and rollback.
-- All state transitions are exposed only through service-role RPCs called by
-- authenticated server routes. No browser client can write release state.

create table public.game_release_events (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete restrict,
  game_version_id uuid not null references public.game_versions(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('submitted_for_review', 'review_approved', 'review_rejected', 'review_changes_requested', 'published', 'rolled_back')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index game_release_events_game_created_idx
  on public.game_release_events(game_id, created_at desc);
create index game_release_events_version_created_idx
  on public.game_release_events(game_version_id, created_at desc);

alter table public.game_release_events enable row level security;
-- Deliberately no client policies: the release ledger is server-readable/writable only.

create or replace function public.submit_game_version_for_review(
  p_version_id uuid,
  p_actor_id uuid,
  p_changelog text
)
returns public.version_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.game_versions%rowtype;
  v_game public.games%rowtype;
begin
  if p_actor_id is null or p_version_id is null
     or p_changelog is null or char_length(btrim(p_changelog)) not between 1 and 2000 then
    raise exception 'invalid_submission' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role in ('developer', 'admin')
  ) then
    raise exception 'developer_role_required' using errcode = '42501';
  end if;

  select * into v_version from public.game_versions
  where id = p_version_id for update;
  if not found then raise exception 'version_not_found' using errcode = 'P0002'; end if;

  select * into v_game from public.games
  where id = v_version.game_id for update;
  if not found or (v_game.owner_id <> p_actor_id and not exists (
    select 1 from public.user_roles ur where ur.user_id = p_actor_id and ur.role = 'admin'
  )) then
    raise exception 'game_access_denied' using errcode = '42501';
  end if;

  if v_game.status = 'archived' or v_version.status <> 'preview_ready' then
    raise exception 'version_not_submittable' using errcode = '55000';
  end if;

  update public.game_versions
  set status = 'in_review',
      changelog = btrim(p_changelog),
      submitted_at = now(),
      reviewed_at = null
  where id = p_version_id;

  if v_game.published_version_id is null then
    update public.games set status = 'in_review' where id = v_game.id;
  end if;

  insert into public.game_release_events(game_id, game_version_id, actor_id, event_type, details)
  values (v_game.id, p_version_id, p_actor_id, 'submitted_for_review',
    jsonb_build_object('version_number', v_version.version_number));

  return 'in_review'::public.version_status;
end;
$$;

create or replace function public.record_game_version_review(
  p_version_id uuid,
  p_reviewer_id uuid,
  p_gate text,
  p_decision text,
  p_notes text default '',
  p_evidence jsonb default '{}'::jsonb
)
returns public.version_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.game_versions%rowtype;
  v_game public.games%rowtype;
  v_next public.version_status;
begin
  if p_reviewer_id is null or p_version_id is null or p_gate is null or p_decision is null
     or p_gate not in ('technical', 'safety', 'learning_quality')
     or p_decision not in ('approved', 'rejected', 'changes_requested')
     or p_evidence is null or jsonb_typeof(p_evidence) <> 'object'
     or char_length(coalesce(p_notes, '')) > 4000 then
    raise exception 'invalid_review_decision' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_reviewer_id and ur.role in ('reviewer', 'admin')
  ) then
    raise exception 'reviewer_role_required' using errcode = '42501';
  end if;

  select * into v_version from public.game_versions
  where id = p_version_id for update;
  if not found then raise exception 'version_not_found' using errcode = 'P0002'; end if;

  select * into v_game from public.games
  where id = v_version.game_id for update;
  if v_game.owner_id = p_reviewer_id then
    raise exception 'self_review_forbidden' using errcode = '42501';
  end if;
  if v_version.status <> 'in_review' then
    raise exception 'version_not_in_review' using errcode = '55000';
  end if;

  if exists (
    select 1 from public.review_decisions rd
    where rd.game_version_id = p_version_id and rd.gate = p_gate
  ) then
    raise exception 'gate_already_decided' using errcode = '23505';
  end if;

  insert into public.review_decisions(
    game_version_id, reviewer_id, gate, decision, notes, evidence
  ) values (
    p_version_id, p_reviewer_id, p_gate, p_decision, coalesce(p_notes, ''), p_evidence
  );

  if p_decision in ('rejected', 'changes_requested') then
    v_next := 'rejected';
  elsif (
    select count(distinct rd.gate) = 3
       and bool_and(rd.decision = 'approved')
    from public.review_decisions rd
    where rd.game_version_id = p_version_id
  ) then
    v_next := 'approved';
  else
    v_next := 'in_review';
  end if;

  update public.game_versions
  set status = v_next,
      reviewed_at = case when v_next in ('approved', 'rejected') then now() else reviewed_at end
  where id = p_version_id;

  if v_next = 'rejected' and v_game.published_version_id is null then
    update public.games set status = 'rejected' where id = v_game.id;
  end if;

  insert into public.game_release_events(game_id, game_version_id, actor_id, event_type, details)
  values (v_game.id, p_version_id, p_reviewer_id,
    case when v_next = 'approved' then 'review_approved'
         when p_decision = 'changes_requested' then 'review_changes_requested'
         else 'review_rejected' end,
    jsonb_build_object('gate', p_gate, 'decision', p_decision, 'status', v_next));

  return v_next;
end;
$$;

create or replace function public.publish_game_version(
  p_version_id uuid,
  p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version public.game_versions%rowtype;
  v_game public.games%rowtype;
  v_previous uuid;
begin
  if p_actor_id is null or p_version_id is null then
    raise exception 'invalid_publish_request' using errcode = '22023';
  end if;

  select * into v_version from public.game_versions
  where id = p_version_id for update;
  if not found then raise exception 'version_not_found' using errcode = 'P0002'; end if;

  select * into v_game from public.games
  where id = v_version.game_id for update;
  if not found then raise exception 'game_not_found' using errcode = 'P0002'; end if;

  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role in ('developer', 'admin')
  ) or (v_game.owner_id <> p_actor_id and not exists (
    select 1 from public.user_roles ur where ur.user_id = p_actor_id and ur.role = 'admin'
  )) then
    raise exception 'publish_access_denied' using errcode = '42501';
  end if;

  if v_game.status = 'archived' or v_version.status <> 'approved' then
    raise exception 'version_not_approved' using errcode = '55000';
  end if;

  if (
    select count(distinct rd.gate) = 3 and bool_and(rd.decision = 'approved')
    from public.review_decisions rd where rd.game_version_id = p_version_id
  ) is not true then
    raise exception 'review_gates_incomplete' using errcode = '55000';
  end if;

  v_previous := v_game.published_version_id;
  if v_previous is not null and v_previous <> p_version_id then
    update public.game_versions
    set status = 'superseded'
    where id = v_previous and game_id = v_game.id and status = 'published';
  end if;

  update public.game_versions
  set status = 'published', published_at = now()
  where id = p_version_id;

  update public.games
  set published_version_id = p_version_id, status = 'published'
  where id = v_game.id;

  insert into public.game_release_events(game_id, game_version_id, actor_id, event_type, details)
  values (v_game.id, p_version_id, p_actor_id, 'published',
    jsonb_build_object('previous_version_id', v_previous));

  return p_version_id;
end;
$$;

create or replace function public.rollback_game_release(
  p_game_id uuid,
  p_target_version_id uuid,
  p_actor_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game public.games%rowtype;
  v_target public.game_versions%rowtype;
  v_previous uuid;
begin
  if p_actor_id is null or p_game_id is null or p_target_version_id is null then
    raise exception 'invalid_rollback_request' using errcode = '22023';
  end if;

  select * into v_game from public.games where id = p_game_id for update;
  if not found then raise exception 'game_not_found' using errcode = 'P0002'; end if;

  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role in ('developer', 'admin')
  ) or (v_game.owner_id <> p_actor_id and not exists (
    select 1 from public.user_roles ur where ur.user_id = p_actor_id and ur.role = 'admin'
  )) then
    raise exception 'rollback_access_denied' using errcode = '42501';
  end if;

  select * into v_target from public.game_versions
  where id = p_target_version_id and game_id = p_game_id for update;
  if not found or v_target.status <> 'superseded' then
    raise exception 'rollback_target_unavailable' using errcode = '55000';
  end if;

  v_previous := v_game.published_version_id;
  if v_previous is null then
    raise exception 'game_has_no_live_version' using errcode = '55000';
  end if;

  update public.game_versions set status = 'superseded'
  where id = v_previous and game_id = p_game_id and status = 'published';

  update public.game_versions set status = 'published', published_at = now()
  where id = p_target_version_id;

  update public.games set published_version_id = p_target_version_id, status = 'published'
  where id = p_game_id;

  insert into public.game_release_events(game_id, game_version_id, actor_id, event_type, details)
  values (p_game_id, p_target_version_id, p_actor_id, 'rolled_back',
    jsonb_build_object('replaced_version_id', v_previous));

  return p_target_version_id;
end;
$$;

revoke all on function public.submit_game_version_for_review(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.record_game_version_review(uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.publish_game_version(uuid, uuid) from public, anon, authenticated;
revoke all on function public.rollback_game_release(uuid, uuid, uuid) from public, anon, authenticated;

grant execute on function public.submit_game_version_for_review(uuid, uuid, text) to service_role;
grant execute on function public.record_game_version_review(uuid, uuid, text, text, text, jsonb) to service_role;
grant execute on function public.publish_game_version(uuid, uuid) to service_role;
grant execute on function public.rollback_game_release(uuid, uuid, uuid) to service_role;
