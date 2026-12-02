-- Make upload completion safe under concurrent/retried completion requests.
-- R2 object verification remains in the trusted API before this RPC is called.
create or replace function public.finalize_game_upload(p_version_id uuid)
returns table (
  final_status public.version_status,
  already_completed boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.version_status;
begin
  select gv.status into v_status
  from public.game_versions gv
  where gv.id = p_version_id
  for update;

  if not found then
    raise exception 'upload_version_not_found' using errcode = 'P0002';
  end if;

  if v_status = 'uploaded' then
    return query select v_status, true;
    return;
  end if;

  if v_status <> 'upload_pending' then
    raise exception 'upload_not_pending' using errcode = '55000';
  end if;

  update public.game_versions gv
  set status = 'uploaded',
      upload_completed_at = coalesce(gv.upload_completed_at, now())
  where gv.id = p_version_id
  returning gv.status into v_status;

  return query select v_status, false;
end;
$$;

revoke all on function public.finalize_game_upload(uuid) from public, anon, authenticated;
grant execute on function public.finalize_game_upload(uuid) to service_role;
