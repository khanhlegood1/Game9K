# GAME9K MVP v1 — implementation status

## Included in this foundation

- Next.js App Router + TypeScript application shell and responsive client UI for PLAY, LEARN, LOYALTY, LAUNCHPAD, and STUDIO.
- Supabase SSR/browser/admin client helpers and email/password registration/login callback.
- PostgreSQL migrations for roles, games, immutable game versions, reviews, learning paths, play sessions, XP ledger, quests, funding projects/rounds/milestones, non-binding supporter intents, moderation, audit logs, learning assessments, streaks, and badges.
- RLS and column-level grants that keep publishing state, validated session state, XP, audit history, reviewer identity, and funding records out of direct client control.
- Creator game-draft API, R2 presigned upload API, R2 completion verification API, and server-validated quest-claim API.
- Dockerfile for Next.js standalone output, `.env.example`, architecture notes, product spec, and acceptance checklist.

## Intentionally not represented as complete

- Supabase and R2 are not connected to a live project; no credentials are included.
- The visible UI still uses sample data. It does not load the catalog API or persist the demo UI interactions.
- Uploaded ZIPs reach `uploaded` only. A worker must inspect archives, reject unsafe paths/symlinks/encryption/zip bombs, extract safely, scan contents, verify root `index.html`, calculate checksums, create manifests, and prepare isolated previews.
- No reviewer dashboard or release service exists yet. Nothing in this code can publish a game version or change the live-version pointer.
- XP claims are server-backed only after a trusted worker has inserted validated evidence. The evidence-generation pipeline and signed gameplay event verification are not included.
- No Launchpad payments, money custody, investment, token, securities, escrow, refund, or profit-sharing features are included. The schema records version-linked rounds and non-binding interest only.
- No deployment to GAME9K.com or production infrastructure has been performed.

## Validation performed for this handoff

- JSON manifests parsed successfully.
- TypeScript/TSX source transpile syntax check completed for all application `.ts` and `.tsx` files.
- Inline JavaScript in the archived v0.1 HTML prototype passed `node --check`.
- SQL migrations were reviewed statically, but they were not applied to a PostgreSQL/Supabase instance in this environment.
- Full `npm run typecheck`, `npm run lint`, and `npm run build` have not been confirmed because dependency installation did not complete in this environment. Run these commands locally after `npm install` and before deployment.

## Next implementation sequence

1. Provision Supabase and R2 in a development environment; apply migrations in order and run RLS integration tests as anon, player, creator, reviewer, admin, and service role.
2. Build the archive-inspection worker and isolated preview origin; add adversarial ZIP fixtures.
3. Build reviewer queues and an audited release service with three required approvals and pointer-based rollback.
4. Replace sample catalog, loyalty, and creator UI data with Supabase queries and server actions/route handlers.
5. Add validated play-session and assessment event ingestion, XP aggregation, streak calculation, and privacy controls.
6. Implement Launchpad due diligence, milestone acceptance, and only then a legally reviewed payment workflow.
