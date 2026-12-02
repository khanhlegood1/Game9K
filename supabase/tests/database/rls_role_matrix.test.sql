-- Runtime RLS matrix for visitor, player, developer, reviewer, admin and worker.
-- Runs only in the disposable PostgreSQL CI database; all fixtures are rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(29);

-- Grant only the SQL privileges needed to exercise row-level policies. These grants
-- are transaction-local and do not change application/hosted-project privileges.
grant usage on schema public, extensions to anon, authenticated, service_role;
grant select on public.profiles, public.user_roles, public.games, public.game_versions,
  public.review_decisions, public.game_release_events to anon, authenticated, service_role;
grant update on public.profiles to authenticated;

insert into auth.users(id, raw_user_meta_data) values
  ('51000000-0000-0000-0000-000000000001', '{"display_name":"Matrix Player"}'),
  ('51000000-0000-0000-0000-000000000002', '{"display_name":"Matrix Developer"}'),
  ('51000000-0000-0000-0000-000000000003', '{"display_name":"Matrix Reviewer"}'),
  ('51000000-0000-0000-0000-000000000004', '{"display_name":"Matrix Admin"}');

insert into public.user_roles(user_id, role) values
  ('51000000-0000-0000-0000-000000000002', 'developer'),
  ('51000000-0000-0000-0000-000000000003', 'reviewer'),
  ('51000000-0000-0000-0000-000000000004', 'admin');

insert into public.games(id, owner_id, slug, title, status) values
  ('52000000-0000-0000-0000-000000000001',
   '51000000-0000-0000-0000-000000000002',
   'matrix-public-game', 'Matrix Public Game', 'published'),
  ('52000000-0000-0000-0000-000000000002',
   '51000000-0000-0000-0000-000000000001',
   'matrix-player-draft', 'Matrix Player Draft', 'draft');

insert into public.game_versions(id, game_id, version_number, status, original_object_key, scan_report) values
  ('53000000-0000-0000-0000-000000000001',
   '52000000-0000-0000-0000-000000000001', 1, 'published', 'matrix/public.zip', '{"malware_scan":"clean"}'),
  ('53000000-0000-0000-0000-000000000002',
   '52000000-0000-0000-0000-000000000002', 1, 'uploaded', 'matrix/draft.zip', '{}'::jsonb);

update public.games
set published_version_id = '53000000-0000-0000-0000-000000000001'
where id = '52000000-0000-0000-0000-000000000001';

-- Anonymous visitor: catalogue and exact live version only; no private identity data.
set local role anon;
select is((select count(*)::integer from public.profiles), 0, 'visitor cannot read profiles');
select is((select count(*)::integer from public.user_roles), 0, 'visitor cannot read role assignments');
select is((select count(*)::integer from public.games), 1, 'visitor sees published catalogue game only');
select is((select count(*)::integer from public.game_versions), 1, 'visitor sees exact live version only');
reset role;

-- Player: own profile/role and own draft, plus public catalogue/live version.
set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000001', true);
select is((select count(*)::integer from public.profiles), 1, 'player reads own profile only');
select is((select count(*)::integer from public.user_roles), 1, 'player reads own player role only');
select is((select count(*)::integer from public.games), 2, 'player reads own draft and public game');
select is((select count(*)::integer from public.game_versions), 2, 'player reads own draft version and public live version');
select is((select count(*)::integer from public.review_decisions), 0, 'player cannot read private review decisions');
update public.profiles set display_name = 'Player Updated'
where id = '51000000-0000-0000-0000-000000000002';
select is((select display_name from public.profiles
  where id = '51000000-0000-0000-0000-000000000002'),
  'Matrix Developer', 'player cannot update another user profile');
reset role;

-- Developer: role membership does not widen table RLS; owner scope still applies.
set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000002', true);
select is((select count(*)::integer from public.profiles), 1, 'developer reads own profile only');
select is((select count(*)::integer from public.user_roles), 2, 'developer reads own player and developer roles');
select is((select count(*)::integer from public.games), 1, 'developer reads own game plus any public games');
select is((select count(*)::integer from public.game_versions), 1, 'developer reads own version plus any live public version');
select is((select count(*)::integer from public.game_release_events), 0, 'developer cannot read server-only release ledger');
reset role;

-- Reviewer: review role alone does not expose private creator data or review records.
set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000003', true);
select is((select count(*)::integer from public.profiles), 1, 'reviewer reads own profile only');
select is((select count(*)::integer from public.user_roles), 2, 'reviewer reads own player and reviewer roles');
select is((select count(*)::integer from public.games), 1, 'reviewer sees public catalogue, not another creator draft');
select is((select count(*)::integer from public.game_versions), 1, 'reviewer sees only public live version through table RLS');
select is((select count(*)::integer from public.review_decisions), 0, 'reviewer reads no private review rows directly');
reset role;

-- Admin: admin role is not a client-side RLS bypass; privileged reads stay server-side.
set local role authenticated;
select set_config('request.jwt.claim.sub', '51000000-0000-0000-0000-000000000004', true);
select is((select count(*)::integer from public.profiles), 1, 'admin client reads own profile only');
select is((select count(*)::integer from public.user_roles), 2, 'admin client reads own player and admin roles');
select is((select count(*)::integer from public.games), 1, 'admin client sees public catalogue only');
select is((select count(*)::integer from public.game_versions), 1, 'admin client sees public live version only');
reset role;

-- Trusted worker/service role bypasses RLS intentionally; API credentials never reach browsers.
set local role service_role;
select is((select count(*)::integer from public.profiles), 4, 'service role can read all fixture profiles');
select is((select count(*)::integer from public.user_roles), 7, 'service role can read all role assignments');
select is((select count(*)::integer from public.games), 2, 'service role can read all games');
select is((select count(*)::integer from public.game_versions), 2, 'service role can read all versions');
select is((select count(*)::integer from public.review_decisions), 0, 'service role sees empty review fixture without invented rows');
reset role;

select * from finish();
rollback;
