-- Atomic claim for the trusted ZIP inspection worker.
-- The service role is the only principal allowed to claim queued uploads.
alter table public.game_versions
  add column if not exists scan_started_at timestamptz;

create or replace function public.claim_next_upload_for_inspection()
returns table (
  version_id uuid,
  game_id uuid,
  original_object_key text,
  upload_expected_size_bytes bigint
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidate as (
    select gv.id
    from public.game_versions gv
    where gv.status = 'uploaded'
      and gv.upload_completed_at is not null
    order by gv.upload_completed_at asc, gv.created_at asc
    for update skip locked
    limit 1
  )
  update public.game_versions gv
  set status = 'scanning',
      scan_started_at = now()
  from candidate
  where gv.id = candidate.id
  returning gv.id, gv.game_id, gv.original_object_key, gv.upload_expected_size_bytes;
end;
$$;

revoke all on function public.claim_next_upload_for_inspection() from public, anon, authenticated;
grant execute on function public.claim_next_upload_for_inspection() to service_role;
