# GAME9K

**Learn through Play. Play to Create. Create the Future.**

GAME9K is a curated educational game ecosystem combining a Netflix-style game discovery experience, Duolingo-inspired player loyalty, and a version-based game launchpad.

## Product pillars

- **PLAY** — curated educational game catalog, discovery, game details and browser play.
- **LEARN** — structured learning paths and skill progression.
- **LOYALTY** — XP, streaks, quests, badges and community progression.
- **LAUNCHPAD** — funding rounds tied to specific game versions and delivery milestones.
- **STUDIO** — developer submission, build/version management, review and release workflow.

## Culture framework

- **K1 · KNOW** — Knowledge, Kreativity, Kuriosity (Individual).
- **K2 · KINSHIP** — Kindness, Keep Promises, Kaizen (Team).
- **K3 · KREATE** — Kinetic, Katalyst, Kingdom (Future).

## Technical direction

- Next.js + TypeScript
- Supabase PostgreSQL, Auth and Row Level Security
- Cloudflare R2 for immutable game builds
- Isolated game-content origins and sandboxed iframes
- Background workers for archive inspection, validation and analytics
- Docker deployment, compatible with Coolify

## Repository contents

- `docs/` — product requirements, architecture, implementation status and acceptance checklist.
- `app/`, `components/`, `lib/` — Next.js application and API foundation.
- `supabase/migrations/` — database schema, RLS policies and seed data.
- `prototype-v0.1/` — standalone interactive HTML prototype.

## Important implementation boundaries

1. Creators cannot directly publish or replace the live game version.
2. XP is issued by trusted server-side validation, not client-submitted balances.
3. Every funding round references a specific game and game version.
4. Game uploads must pass archive safety checks, technical validation and review before release.
5. XP/loyalty records are separate from financial/funding ledgers.

## Status

This repository captures the GAME9K product blueprint and MVP engineering foundation. External Supabase and Cloudflare credentials, production deployment, full archive scanning workers, payment processing and legal funding operations must be configured and validated separately.

See [MVP Specification](docs/MVP-SPEC.md), [Architecture](docs/ARCHITECTURE.md), [Implementation Status](docs/IMPLEMENTATION-STATUS.md), and [Acceptance Checklist](docs/ACCEPTANCE-CHECKLIST.md).
