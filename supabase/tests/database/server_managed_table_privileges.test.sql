-- Direct client access to server-managed analytics, Arena and release records
-- must remain unavailable even if a future migration accidentally adds policies.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(32);

select ok(not has_table_privilege('anon','public.badge_definitions','ALL'),'anon cannot access badge_definitions');
select ok(not has_table_privilege('authenticated','public.badge_definitions','ALL'),'authenticated cannot access badge_definitions');
select ok(not has_table_privilege('anon','public.daily_activity','ALL'),'anon cannot access daily_activity');
select ok(not has_table_privilege('authenticated','public.daily_activity','ALL'),'authenticated cannot access daily_activity');
select ok(not has_table_privilege('anon','public.daily_quest_progress','ALL'),'anon cannot access daily_quest_progress');
select ok(not has_table_privilege('authenticated','public.daily_quest_progress','ALL'),'authenticated cannot access daily_quest_progress');
select ok(not has_table_privilege('anon','public.game_release_events','ALL'),'anon cannot access game_release_events');
select ok(not has_table_privilege('authenticated','public.game_release_events','ALL'),'authenticated cannot access game_release_events');
select ok(not has_table_privilege('anon','public.play_activity_events','ALL'),'anon cannot access play_activity_events');
select ok(not has_table_privilege('authenticated','public.play_activity_events','ALL'),'authenticated cannot access play_activity_events');
select ok(not has_table_privilege('anon','public.play_sessions','ALL'),'anon cannot access play_sessions');
select ok(not has_table_privilege('authenticated','public.play_sessions','ALL'),'authenticated cannot access play_sessions');
select ok(not has_table_privilege('anon','public.playtest_battles','ALL'),'anon cannot access playtest_battles');
select ok(not has_table_privilege('authenticated','public.playtest_battles','ALL'),'authenticated cannot access playtest_battles');
select ok(not has_table_privilege('anon','public.playtest_events','ALL'),'anon cannot access playtest_events');
select ok(not has_table_privilege('authenticated','public.playtest_events','ALL'),'authenticated cannot access playtest_events');
select ok(not has_table_privilege('anon','public.playtest_sessions','ALL'),'anon cannot access playtest_sessions');
select ok(not has_table_privilege('authenticated','public.playtest_sessions','ALL'),'authenticated cannot access playtest_sessions');
select ok(not has_table_privilege('anon','public.playtest_votes','ALL'),'anon cannot access playtest_votes');
select ok(not has_table_privilege('authenticated','public.playtest_votes','ALL'),'authenticated cannot access playtest_votes');
select ok(not has_table_privilege('anon','public.quest_definitions','ALL'),'anon cannot access quest_definitions');
select ok(not has_table_privilege('authenticated','public.quest_definitions','ALL'),'authenticated cannot access quest_definitions');
select ok(not has_table_privilege('anon','public.review_decisions','ALL'),'anon cannot access review_decisions');
select ok(not has_table_privilege('authenticated','public.review_decisions','ALL'),'authenticated cannot access review_decisions');
select ok(not has_table_privilege('anon','public.user_badges','ALL'),'anon cannot access user_badges');
select ok(not has_table_privilege('authenticated','public.user_badges','ALL'),'authenticated cannot access user_badges');
select ok(not has_table_privilege('anon','public.xp_ledger','ALL'),'anon cannot access xp_ledger');
select ok(not has_table_privilege('authenticated','public.xp_ledger','ALL'),'authenticated cannot access xp_ledger');

select ok(not exists (
  select 1 from (values
    ('public.play_activity_events_id_seq'::regclass),
    ('public.playtest_events_id_seq'::regclass),
    ('public.xp_ledger_id_seq'::regclass)
  ) as seqs(sequence_oid)
  cross join (values ('anon'),('authenticated')) as roles(role_name)
  where has_sequence_privilege(role_name, sequence_oid, 'USAGE')
     or has_sequence_privilege(role_name, sequence_oid, 'SELECT')
     or has_sequence_privilege(role_name, sequence_oid, 'UPDATE')
),'API roles cannot use server-managed identity sequences');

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
