-- Cover all 31 public-schema foreign keys currently reported by the
-- Supabase unindexed_foreign_keys advisor. Indexes use FK column order so
-- PostgreSQL can use them for joins and parent-row UPDATE/DELETE checks.
-- No table data or constraints are changed.
CREATE INDEX IF NOT EXISTS creator_project_feedback_author_id_idx ON public.creator_project_feedback (author_id);
CREATE INDEX IF NOT EXISTS creator_projects_circle_id_idx ON public.creator_projects (circle_id);
CREATE INDEX IF NOT EXISTS daily_quest_progress_quest_id_idx ON public.daily_quest_progress (quest_id);
CREATE INDEX IF NOT EXISTS game_knowledge_mappings_created_by_idx ON public.game_knowledge_mappings (created_by);
CREATE INDEX IF NOT EXISTS game_release_events_actor_id_idx ON public.game_release_events (actor_id);
CREATE INDEX IF NOT EXISTS games_published_version_id_id_idx ON public.games (published_version_id, id);
CREATE INDEX IF NOT EXISTS knowledge_nodes_created_by_idx ON public.knowledge_nodes (created_by);
CREATE INDEX IF NOT EXISTS launchpad_contributions_reviewed_by_idx ON public.launchpad_contributions (reviewed_by);
CREATE INDEX IF NOT EXISTS launchpad_milestones_created_by_idx ON public.launchpad_milestones (created_by);
CREATE INDEX IF NOT EXISTS launchpad_programs_created_by_idx ON public.launchpad_programs (created_by);
CREATE INDEX IF NOT EXISTS learning_circle_challenges_created_by_idx ON public.learning_circle_challenges (created_by);
CREATE INDEX IF NOT EXISTS learning_circles_owner_id_idx ON public.learning_circles (owner_id);
CREATE INDEX IF NOT EXISTS learning_paths_created_by_idx ON public.learning_paths (created_by);
CREATE INDEX IF NOT EXISTS learning_step_completions_enrollment_id_path_id_idx ON public.learning_step_completions (enrollment_id, path_id);
CREATE INDEX IF NOT EXISTS learning_step_completions_game_id_idx ON public.learning_step_completions (game_id);
CREATE INDEX IF NOT EXISTS learning_step_completions_step_id_path_id_idx ON public.learning_step_completions (step_id, path_id);
CREATE INDEX IF NOT EXISTS learning_step_knowledge_mappings_created_by_idx ON public.learning_step_knowledge_mappings (created_by);
CREATE INDEX IF NOT EXISTS play_activity_events_player_id_idx ON public.play_activity_events (player_id);
CREATE INDEX IF NOT EXISTS play_sessions_version_id_idx ON public.play_sessions (version_id);
CREATE INDEX IF NOT EXISTS playtest_battles_version_a_id_game_id_idx ON public.playtest_battles (version_a_id, game_id);
CREATE INDEX IF NOT EXISTS playtest_battles_version_b_id_game_id_idx ON public.playtest_battles (version_b_id, game_id);
CREATE INDEX IF NOT EXISTS playtest_battles_created_by_idx ON public.playtest_battles (created_by);
CREATE INDEX IF NOT EXISTS playtest_events_player_id_idx ON public.playtest_events (player_id);
CREATE INDEX IF NOT EXISTS playtest_sessions_left_version_id_idx ON public.playtest_sessions (left_version_id);
CREATE INDEX IF NOT EXISTS playtest_sessions_player_id_idx ON public.playtest_sessions (player_id);
CREATE INDEX IF NOT EXISTS playtest_sessions_right_version_id_idx ON public.playtest_sessions (right_version_id);
CREATE INDEX IF NOT EXISTS playtest_votes_player_id_idx ON public.playtest_votes (player_id);
CREATE INDEX IF NOT EXISTS playtest_votes_selected_version_id_idx ON public.playtest_votes (selected_version_id);
CREATE INDEX IF NOT EXISTS review_decisions_reviewer_id_idx ON public.review_decisions (reviewer_id);
CREATE INDEX IF NOT EXISTS user_badges_badge_id_idx ON public.user_badges (badge_id);
CREATE INDEX IF NOT EXISTS user_roles_granted_by_idx ON public.user_roles (granted_by);
