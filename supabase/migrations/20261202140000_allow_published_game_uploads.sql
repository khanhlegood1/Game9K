-- Allow creators to prepare a new immutable version while the current version remains live.
-- The published_version_id pointer is intentionally not modified by upload intent creation.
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
