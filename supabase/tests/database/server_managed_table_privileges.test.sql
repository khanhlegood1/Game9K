-- Direct client access to server-managed analytics, Arena and release records
-- must remain unavailable even if a future migration accidentally adds policies.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(31);

select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.badge_definitions'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on badge_definitions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.badge_definitions'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on badge_definitions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.daily_activity'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on daily_activity');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.daily_activity'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on daily_activity');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.daily_quest_progress'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on daily_quest_progress');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.daily_quest_progress'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on daily_quest_progress');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.game_release_events'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on game_release_events');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.game_release_events'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on game_release_events');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.play_activity_events'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on play_activity_events');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.play_activity_events'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on play_activity_events');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.play_sessions'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on play_sessions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.play_sessions'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on play_sessions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_battles'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on playtest_battles');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_battles'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on playtest_battles');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_events'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on playtest_events');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_events'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on playtest_events');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_sessions'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on playtest_sessions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_sessions'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on playtest_sessions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_votes'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on playtest_votes');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.playtest_votes'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on playtest_votes');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.quest_definitions'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on quest_definitions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.quest_definitions'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on quest_definitions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.review_decisions'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on review_decisions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.review_decisions'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on review_decisions');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.user_badges'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on user_badges');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.user_badges'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on user_badges');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.xp_ledger'::regclass and acl.grantee in (0, 'anon'::regrole::oid)), 'anon has no direct or PUBLIC ACL on xp_ledger');
select ok(not exists (select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl where c.oid='public.xp_ledger'::regclass and acl.grantee in (0, 'authenticated'::regrole::oid)), 'authenticated has no direct or PUBLIC ACL on xp_ledger');

select ok(not exists (
  select 1 from pg_class c cross join lateral aclexplode(c.relacl) acl
  where c.oid in ('public.play_activity_events_id_seq'::regclass,
                  'public.playtest_events_id_seq'::regclass,
                  'public.xp_ledger_id_seq'::regclass)
    and acl.grantee in (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid)
),'API roles have no ACL on server-managed identity sequences');

select ok(not exists (
  select 1 from (values
    ('public.badge_definitions'::regclass),('public.daily_activity'::regclass),
    ('public.daily_quest_progress'::regclass),('public.game_release_events'::regclass),
    ('public.play_activity_events'::regclass),('public.play_sessions'::regclass),
    ('public.playtest_battles'::regclass),('public.playtest_events'::regclass),
    ('public.playtest_sessions'::regclass),('public.playtest_votes'::regclass),
    ('public.quest_definitions'::regclass),('public.review_decisions'::regclass),
    ('public.user_badges'::regclass),('public.xp_ledger'::regclass)
  ) as tables(table_oid)
  where not has_table_privilege('service_role',table_oid,'SELECT')
     or not has_table_privilege('service_role',table_oid,'INSERT')
     or not has_table_privilege('service_role',table_oid,'UPDATE')
     or not has_table_privilege('service_role',table_oid,'DELETE')
),'service_role retains its existing table privileges');

select ok(
  has_sequence_privilege('service_role','public.play_activity_events_id_seq','USAGE')
  and has_sequence_privilege('service_role','public.playtest_events_id_seq','USAGE')
  and has_sequence_privilege('service_role','public.xp_ledger_id_seq','USAGE'),
  'service_role retains identity sequence usage'
);

select * from finish();
rollback;
