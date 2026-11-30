# GAME9K version review and release workflow

## State model

A build is private until it passes archive inspection and human review:

`uploaded → scanning → preview_ready → in_review → approved → published`

A reviewer rejection or changes-requested decision moves the immutable version to `rejected`. A new upload creates a new version; an inspected build is never edited in place. A previously live version becomes `superseded` when replaced and can be selected for rollback.

A game that already has a live version remains `published` while a newer version is under review or is rejected. The public catalogue pointer is changed only by the atomic publish/rollback RPC. A game with no live version uses `in_review` / `rejected` until the first release.

## Review gates

Three independent gates are required, each with one immutable decision:
- `technical`: inspect the generated manifest and inspection report.
- `safety`: review executable behavior, external network use and content safety.
- `learning_quality`: review age suitability, learning objectives and educational quality.

Only three `approved` decisions transition a version to `approved`. `rejected` and `changes_requested` block publication. The reviewer cannot review a game they own. Reviewer/admin role assignment remains a trusted administrative operation; signup never grants reviewer or developer privileges.

## Server-only database API

Migration `20261201040000_version_review_publish.sql` creates:
- `submit_game_version_for_review`: owner/developer submits a `preview_ready` version with changelog.
- `record_game_version_review`: reviewer/admin records one decision per gate.
- `publish_game_version`: owner/developer or admin publishes an approved version after all gates pass.
- `rollback_game_release`: owner/developer or admin atomically restores a previously published version.
- `game_release_events`: append-only release audit ledger.

All RPCs are SECURITY DEFINER with an empty search_path and EXECUTE granted only to `service_role`. The application server must authenticate the session and pass the authenticated actor ID; never accept actor IDs from request bodies. Preview capabilities are scope-signed: developer tokens are valid only for `preview_ready`, reviewer tokens only for `in_review`. Client RLS cannot write release states, decisions or audit events.

## Operational sequence

1. Apply migrations to the intended Supabase project.
2. Provision developer/reviewer roles through a trusted admin process; never expose role assignment to browser clients.
3. Developer opens an inspected preview and submits a changelog for review.
4. Reviewer opens the queue, inspects the build/report, then records all three gate decisions.
5. Once approved, the developer or admin explicitly publishes.
6. If a release regresses, select a previous `superseded` version and invoke rollback.
7. Verify the public catalogue points to exactly one live version and that the prior version remains available for rollback.

The migration and application routes are repository changes only. They do not apply themselves to a Supabase project or provision reviewer accounts.
