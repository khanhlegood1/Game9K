-- Append-only audit trail for privileged ZIP Worker administration.
create table public.worker_admin_audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in (
    'retry_requested','requeue_requested','quarantine_requested',
    'reconciliation_apply_requested','inspection_replay_requested'
  )),
  game_version_id uuid references public.game_versions(id) on delete restrict,
  reason text not null default '' check (char_length(reason) <= 500),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 8192),
  created_at timestamptz not null default now()
);
create index worker_admin_audit_events_created_idx on public.worker_admin_audit_events(created_at desc);
create index worker_admin_audit_events_actor_idx on public.worker_admin_audit_events(actor_user_id, created_at desc);
create index worker_admin_audit_events_version_idx on public.worker_admin_audit_events(game_version_id, created_at desc) where game_version_id is not null;
alter table public.worker_admin_audit_events enable row level security;
revoke all on public.worker_admin_audit_events from public, anon, authenticated, service_role;
grant select on public.worker_admin_audit_events to service_role;

create or replace function public.prevent_worker_admin_audit_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'worker_admin_audit_events_are_append_only' using errcode = '55000';
end;
$$;
create trigger worker_admin_audit_events_append_only
before update or delete on public.worker_admin_audit_events
for each row execute function public.prevent_worker_admin_audit_mutation();

create or replace function public.record_worker_admin_event(
  p_action text, p_game_version_id uuid default null,
  p_reason text default '', p_metadata jsonb default '{}'::jsonb
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_event_id uuid;
begin
  if v_actor is null then
    raise exception 'worker_admin_actor_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.user_roles ur
    where ur.user_id = v_actor and ur.role = 'admin'::public.app_role
  ) then
    raise exception 'worker_admin_role_required' using errcode = '42501';
  end if;
  if p_action not in (
    'retry_requested','requeue_requested','quarantine_requested',
    'reconciliation_apply_requested','inspection_replay_requested'
  ) then
    raise exception 'worker_admin_action_invalid' using errcode = '22023';
  end if;
  if p_reason is null or char_length(p_reason) > 500
    or p_metadata is null or jsonb_typeof(p_metadata) <> 'object'
    or octet_length(p_metadata::text) > 8192 then
    raise exception 'worker_admin_audit_payload_invalid' using errcode = '22023';
  end if;
  insert into public.worker_admin_audit_events(actor_user_id,action,game_version_id,reason,metadata)
  values(v_actor,p_action,p_game_version_id,p_reason,p_metadata)
  returning id into v_event_id;
  return v_event_id;
end;
$$;
revoke all on function public.record_worker_admin_event(text,uuid,text,jsonb) from public, anon;
grant execute on function public.record_worker_admin_event(text,uuid,text,jsonb) to authenticated;
