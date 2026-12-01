-- Secure creator access and upload-intent metadata foundation.
-- R2 signing and archive processing remain separate trusted services.
alter type public.version_status add value if not exists 'upload_pending';

create or replace function public.has_current_user_role(required_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = (select auth.uid())
      and ur.role = required_role
  );
$$;

revoke all on function public.has_current_user_role(public.app_role) from public;
grant execute on function public.has_current_user_role(public.app_role) to authenticated;

alter table public.game_versions
  add column if not exists upload_intent_id uuid unique default gen_random_uuid(),
  add column if not exists original_filename text,
  add column if not exists upload_expected_size_bytes bigint,
  add column if not exists upload_expires_at timestamptz,
  add column if not exists upload_completed_at timestamptz,
  add column if not exists scan_report jsonb not null default '{}'::jsonb;

alter table public.game_versions
  add constraint game_versions_expected_size_positive
  check (upload_expected_size_bytes is null or upload_expected_size_bytes between 1 and 104857600);

alter table public.game_versions
  add constraint game_versions_original_filename_length
  check (original_filename is null or char_length(original_filename) between 1 and 255);

create index if not exists game_versions_upload_pending_idx
  on public.game_versions(status, upload_expires_at)
  where status = 'upload_pending'::public.version_status;

drop policy if exists "games_owner_insert_draft" on public.games;
create policy "games_owner_insert_draft" on public.games
for insert to authenticated
with check (
  owner_id = (select auth.uid())
  and status = 'draft'
  and published_version_id is null
  and (
    (select public.has_current_user_role('developer'::public.app_role))
    or (select public.has_current_user_role('admin'::public.app_role))
  )
);

drop policy if exists "games_owner_update_unpublished" on public.games;
create policy "games_owner_update_unpublished" on public.games
for update to authenticated
using (
  owner_id = (select auth.uid())
  and status in ('draft', 'rejected')
  and (
    (select public.has_current_user_role('developer'::public.app_role))
    or (select public.has_current_user_role('admin'::public.app_role))
  )
)
with check (
  owner_id = (select auth.uid())
  and status in ('draft', 'rejected')
  and published_version_id is null
  and (
    (select public.has_current_user_role('developer'::public.app_role))
    or (select public.has_current_user_role('admin'::public.app_role))
  )
);
