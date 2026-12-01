# GAME9K

**Learn through Play. Play to Create. Create the Future.**

GAME9K is a curated educational HTML5 game ecosystem: players discover and play reviewed games, follow structured learning paths, build with other learners, and publish creator projects.

## Product pillars
- **PLAY** — curated game discovery, game details and browser play.
- **LEARN** — structured learning paths, objectives and validated progress.
- **KINSHIP** — learning circles, team challenges and shared progress.
- **KREATE** — creator project drafts, showcases and structured community feedback.
- **LOYALTY** — server-validated XP and player progression.
- **LAUNCHPAD** — version-linked programs, delivery milestones and evidence review. No payments, custody or financial/token rewards.
- **STUDIO** — developer game submission, immutable builds, isolated previews, review, release and rollback.

## Culture framework
- **K1 · KNOW** — Knowledge, Kreativity, Kuriosity (Individual).
- **K2 · KINSHIP** — Kindness, Keep Promises, Kaizen (Team).
- **K3 · KREATE** — Kinetic, Katalyst, Kingdom (Future).
- **K4 · LAUNCHPAD** — milestone-based delivery and evidence.

## Technical stack
- Next.js 16, React 19 and TypeScript
- Supabase PostgreSQL, Auth and Row Level Security
- Cloudflare R2 for private quarantine and inspected game builds
- Cloudflare Worker on a dedicated preview origin, with sandboxed iframes
- Node.js ZIP-inspection worker
- Docker / Docker Compose deployment for `apps/web` and ZIP worker; Coolify target
- GitHub Actions for web, worker, Docker, preview-runtime and database validation

## Repository layout
- `apps/web/` — Vercel Web project (Next.js application, Dockerfile, server actions and current API routes).
- `apps/api/` — Vercel API project (Node.js Functions; API extraction is staged separately).
- `web/` — legacy source retained temporarily for compatibility; `apps/web/` is the new deployment source of truth.
- `worker/` — Node.js archive inspection worker and Dockerfile.
- `runtime/preview-worker/` — isolated Cloudflare game-preview runtime.
- `docker-compose.yml` — Coolify/Docker Compose web + ZIP worker services.
- `supabase/migrations/` and `supabase/tests/` — ordered schema migrations and pgTAP tests.
- `docs/` — product, architecture, operations and acceptance documentation.
- Root `index.html` — static prototype deployed separately through GitHub Pages.

## Security and product boundaries
1. Game builds are immutable; creators cannot directly replace a live build.
2. ZIPs enter private quarantine and must pass archive validation before isolated preview.
3. Preview content runs on a separate origin and never receives the application session.
4. XP is issued only from trusted server-side validation, not client-submitted balances.
5. Launchpad currently records programs, milestones and evidence only. It does not implement payments, custody, investment, tokens, escrow, refunds or profit sharing.

## Current deployment status
The repository contains application code and Docker deployment definitions. Vercel project roots are `apps/web` and `apps/api`; the API Functions project is scaffolded on the Node.js runtime while existing Next.js API routes remain in the Web app until their staged extraction. External Supabase and Cloudflare resources still require provisioning and configuration. A green GitHub Pages deployment publishes only the root static prototype; it does **not** deploy the Next.js app, database migrations, Node worker or Cloudflare preview Worker.

See [Implementation Status](docs/IMPLEMENTATION-STATUS.md), [Deployment Readiness](docs/DEPLOYMENT-READINESS.md), [Architecture](docs/ARCHITECTURE.md), and [Acceptance Checklist](docs/ACCEPTANCE-CHECKLIST.md).
