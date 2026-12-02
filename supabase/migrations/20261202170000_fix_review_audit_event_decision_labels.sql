-- Keep release audit event types aligned with each individual gate decision.
-- Previously, an approved gate was recorded as review_rejected until the
-- third gate completed, making the Studio release timeline misleading.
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
    case when p_decision = 'approved' then 'review_approved'
         when p_decision = 'changes_requested' then 'review_changes_requested'
         else 'review_rejected' end,
    jsonb_build_object('gate', p_gate, 'decision', p_decision, 'status', v_next));

  return v_next;
end;
$$;

revoke all on function public.record_game_version_review(uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.record_game_version_review(uuid, uuid, text, text, text, jsonb) to service_role;
