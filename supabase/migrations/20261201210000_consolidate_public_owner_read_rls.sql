-- Consolidate overlapping public-read and owner-read SELECT policies.
-- Preserve anonymous public visibility and authenticated owner visibility while
-- reducing multiple permissive policy evaluation on these three tables.
drop policy "Owners read own creator projects" on public.creator_projects;
drop policy "Published creator projects are public" on public.creator_projects;
create policy "creator_projects_public_or_owner_read"
on public.creator_projects
for select
to anon, authenticated
using (
  status = 'published'::text
  or owner_id = (select auth.uid())
);

drop policy "game_versions_owner_read" on public.game_versions;
drop policy "game_versions_public_read_live" on public.game_versions;
create policy "game_versions_public_or_owner_read"
on public.game_versions
for select
to anon, authenticated
using (
  exists (
    select 1
    from public.games g
    where g.id = game_versions.game_id
      and g.owner_id = (select auth.uid())
  )
  or exists (
    select 1
    from public.games g
    where g.published_version_id = game_versions.id
      and g.status = 'published'::public.game_status
  )
);

drop policy "games_owner_read_all" on public.games;
drop policy "games_public_read_published" on public.games;
create policy "games_public_or_owner_read"
on public.games
for select
to anon, authenticated
using (
  (status = 'published'::public.game_status and published_version_id is not null)
  or owner_id = (select auth.uid())
);
