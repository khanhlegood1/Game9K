# GAME9K Learning Paths & Curriculum

## Scope

The first curriculum release supports curated, staff-published learning paths. Each path contains ordered steps linked to published games. A step includes a learning objective and a server-enforced minimum active-play duration.

Routes:
- \`/learn\`: discover published paths.
- \`/learn/[slug]\`: inspect a path, enroll, and play its ordered steps.
- \`/learn/me\`: view personal enrollment and completion progress.
- \`POST /api/learning-paths/[pathId]/enroll\`: authenticated enrollment.

## Progress integrity

A player cannot mark a step complete from the browser. The enrollment endpoint calls the service-role-only \`enroll_learning_path\` RPC. Completion is written by a database trigger after \`end_game_play_session\` updates a play session.

The trigger requires:
- A session owned by the enrolled player.
- A matching game in an active enrollment.
- The learning path still published.
- Server-derived \`active_seconds\` meeting the step's configured minimum (60–1,800 seconds).

Completion is idempotent per enrollment and step. When every step has a completion record, the enrollment becomes completed. A player may complete different steps in separate sessions; a session can complete at most one step per learning path, and can advance multiple separate paths.

**Interpretation:** this proves qualifying participation time, not that a learner understood or mastered the objective. There are no client-submitted quiz scores, self-attested completion flags, or client-side XP awards.

## Data and access

- \`learning_paths\`: curated path metadata and publication status.
- \`learning_path_steps\`: ordered game-linked objectives and time thresholds.
- \`learning_path_enrollments\`: one enrollment per player and path.
- \`learning_step_completions\`: immutable server-derived completion evidence.

RLS allows public reads of published paths/steps and owners to read their own enrollments/completions. No direct client write policies exist. Trusted server routes use the service role; session completion is produced by a database trigger.

Path authoring and publication are intentionally not exposed in the player UI. Admin curation tooling is a separate follow-up.

## Operational requirements

Apply the new migration \`20261201070000_learning_paths_curriculum.sql\` before deploying the web app. The migration has not been applied to any hosted Supabase project by this change. The feature does not seed sample paths or invent catalog games; published paths appear after curated content is inserted by an authorized operator.
