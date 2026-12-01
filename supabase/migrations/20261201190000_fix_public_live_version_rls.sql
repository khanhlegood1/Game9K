-- Correctly correlate public version visibility to the outer game_versions row.
-- The unqualified "id" in the original policy resolved to games.id inside EXISTS,
-- making the policy compare a game's published_version_id to its own game id.
alter policy "game_versions_public_read_live"
on public.game_versions
using (
  exists (
    select 1
    from public.games g
    where g.published_version_id = game_versions.id
      and g.status = 'published'::public.game_status
  )
);
