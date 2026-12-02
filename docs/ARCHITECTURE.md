# GAME9K technical architecture v1

## Runtime boundaries

| Plane | Technology | Responsibility |
|---|---|---|
| Web | Next.js App Router, TypeScript | PLAY, LEARN, LOYALTY, LAUNCHPAD, STUDIO, admin surfaces |
| Identity | Supabase Auth + `@supabase/ssr` | Cookie sessions, player/creator/staff identity |
| Data | Supabase PostgreSQL + RLS | Catalog, versions, learning progress, XP, reviews, funding project metadata |
| Quarantine storage | Cloudflare R2 private bucket | Raw ZIP build upload; never public |
| Game delivery | Separate content origin + CDN | Approved, immutable game builds only |
| Processing | Background worker (to be built) | ZIP inspection, checksum, safe extraction, malware scanning, manifest and thumbnail |
| Funding | App database + legally reviewed payment provider (future) | Version-linked round, public updates, milestone evidence; payment not included in this foundation |

## Release state machine

`draft → quarantined → uploaded → scanning → technical_review → content_review → learning_review → playtest → approved → live`

Recoverable states: `changes_requested`, `failed_validation`. Terminal states: `rejected`, `archived`.

Only an authorized server workflow can move a version into review, approved, or live. The `games.live_version_id` pointer is updated as part of release publication. Rollback changes the pointer to a prior approved version; it does not modify build assets or version history.

## Game isolation

The eventual runtime should serve each approved build from a content origin separate from the authenticated application origin. Use an iframe with the smallest necessary `sandbox` token set, a restrictive Content Security Policy, and a message bridge with an explicit allowlist. Do not put Supabase session cookies or privileged API credentials on the game origin. The exact sandbox permissions must be tested per game API before approval.

## XP integrity

The web client can display XP but cannot mint it. A trusted event validator produces `quest_evidence` after verifying the relevant play session, assessment, or approved feedback. `claim_quest` atomically consumes one evidence row, checks the local daily/weekly period, writes a unique XP event, and records the claim. The unique idempotency key and append-only table prevent replayed claims.

## Launchpad boundary

The current schema models a funding round's exact target version, deliverables, risk disclosures, terms version, dates, and milestone evidence. It deliberately omits card processing, stored balances, custody, escrow, refunds, equity, tokens, profit share, and securities. Before receiving money, decide the legal model and markets, then implement a payment workflow with explicit reconciliation, cancellation, refunds, disputes, and audit evidence.

## Required next engineering work

1. Build archive inspection/scan worker and safe ZIP extraction.
2. Add reviewer queue and reviewer checklist UI for technical, content/safety, and learning quality.
3. Build release service that checks all three approvals and atomically changes the live version pointer.
4. Implement signed play-session events and assessment evidence validation.
5. Wire public catalog and player profile to Supabase data.
6. Add admin role management, audit trail UI, moderation, and incident workflows.
7. Only then implement Launchpad payment model after legal and provider review.

## C4 architecture diagrams

The architecture is documented in four C4 levels under [docs/architecture/C4](./architecture/C4/README.md):

- [C1 — System Context](./architecture/C4/C1-context.md)
- [C2 — Containers](./architecture/C4/C2-containers.md)
- [C3 — Components](./architecture/C4/C3-components.md)
- [C4 — Code and critical flows](./architecture/C4/C4-code-and-flows.md)

These diagrams distinguish repository implementation from infrastructure that still requires production provisioning and verification.
