-- These relations are deliberately accessed through trusted server routes and
-- service-role RPCs. RLS without policies currently blocks row access, but the
-- default API-role table grants are broader than the intended access contract.
-- Remove direct Data API privileges and make the backend-only grant explicit.
revoke all privileges on table
  public.badge_definitions,
  public.daily_activity,
  public.daily_quest_progress,
  public.game_release_events,
  public.play_activity_events,
  public.play_sessions,
  public.playtest_battles,
  public.playtest_events,
  public.playtest_sessions,
  public.playtest_votes,
  public.quest_definitions,
  public.review_decisions,
  public.user_badges,
  public.xp_ledger
from public, anon, authenticated;

grant all privileges on table
  public.badge_definitions,
  public.daily_activity,
  public.daily_quest_progress,
  public.game_release_events,
  public.play_activity_events,
  public.play_sessions,
  public.playtest_battles,
  public.playtest_events,
  public.playtest_sessions,
  public.playtest_votes,
  public.quest_definitions,
  public.review_decisions,
  public.user_badges,
  public.xp_ledger
to service_role;

-- Identity sequences belong to the same server-managed write paths.
revoke all privileges on sequence
  public.play_activity_events_id_seq,
  public.playtest_events_id_seq,
  public.xp_ledger_id_seq
from public, anon, authenticated;

grant usage, select, update on sequence
  public.play_activity_events_id_seq,
  public.playtest_events_id_seq,
  public.xp_ledger_id_seq
to service_role;
