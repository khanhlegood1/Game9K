# GAME9K MVP acceptance checklist

## Catalog and game runtime
- [ ] Public catalog returns only `published` + `public` games.
- [ ] A player can view the current live version and reviewed learning outcomes.
- [ ] No draft, uploaded, quarantined, rejected, or review-pending build is delivered publicly.
- [ ] Game runs on a separate origin with tested sandbox/CSP restrictions.

## Creator upload and review
- [ ] Only a signed-in `creator` can request upload URLs for a game they own.
- [ ] Upload URL expires quickly and is restricted to one object key and PUT.
- [ ] ZIP size and content type are checked before issuing the URL.
- [ ] Completion verifies the object exists and the actual byte count matches.
- [ ] Archive worker rejects zip-slip paths, symlinks, encrypted archives, excessive entry counts, oversized expansion, suspicious compression ratios, and missing root `index.html`.
- [ ] SHA-256, manifest, scan verdict, and immutable storage identity are recorded.
- [ ] Reviewer decisions are permission-checked and reasoned.
- [ ] Publication requires all required review types to pass.
- [ ] New release does not overwrite the prior live build; rollback is pointer-based.

## Learning and loyalty
- [ ] Learning path has explicit objectives and per-item evidence rules.
- [ ] A completion event alone does not assert mastery unless the assessment rule says so.
- [ ] Validated quest evidence is inserted by trusted backend processing only.
- [ ] A player cannot write or edit `xp_events` or `quest_evidence` directly.
- [ ] Repeated quest claims are idempotent per user/quest/period.
- [ ] Streak and leaderboard are opt-in/privacy-aware and support pause/grace rules.

## Launchpad
- [ ] Each round targets exactly one `game_version_id` belonging to the same game.
- [ ] Scope, goal, dates, terms version, risk disclosure, and budget are visible before a round opens.
- [ ] Every funded milestone has deliverables, due date, evidence, and an authorized acceptance decision.
- [ ] A subsequent round is blocked until prior milestone reporting is accepted or formally remediated.
- [ ] No money is accepted until payment, legal, tax, consumer, refund, custody, and dispute rules are approved.

## Operations
- [ ] Roles are provisioned by admin process; users cannot self-assign elevated roles.
- [ ] Audit log captures reviewer decisions, release, rollback, funding updates, and moderation actions.
- [ ] Error monitoring, backups, retention, incident handling, and moderation SLAs are documented.
