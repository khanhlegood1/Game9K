# GAME9K Web App

The Next.js App Router application for PLAY, LEARN, KINSHIP, KREATE, LOYALTY, LAUNCHPAD and STUDIO. The root `index.html` remains a separate static prototype and is still deployed by the GitHub Pages workflow.

## Requirements

- Node.js 22 (the repository CI uses Node.js 22)
- npm

## Local setup

```bash
cd web
cp .env.example .env.local
# Fill in the Supabase project URL and anon key.
# Set NEXT_PUBLIC_SITE_URL=http://localhost:3000 for local signup callbacks.
npm install
npm run dev
```

Open http://localhost:3000.

## Validation

```bash
npm run typecheck
npm run lint
npm run build
npm run start
```

## Implemented application areas

- Supabase SSR/browser clients and email/password authentication.
- Creator Studio game records, private R2 upload-intent and upload-completion APIs.
- Version submission, isolated preview, review decisions, publication and rollback flows.
- Player game catalog/runtime, play sessions, Playtest Arena and leaderboard surfaces.
- Learning paths, K1 KNOW, K2 Kinship circles, K3 creator showcase and K4 Launchpad milestones/evidence.
- Loyalty dashboard backed by server-side data access.

The existence of routes and code does not mean external infrastructure is configured or production-tested. The web app requires Supabase and, for upload/preview workflows, R2 and preview Worker configuration. Review [Deployment Readiness](../docs/DEPLOYMENT-READINESS.md) before deploying.

## Deployment note

`next.config.ts` enables Next.js standalone output. A Dockerfile or Docker Compose deployment definition is not currently included in this repository. Coolify can deploy the app using a supported Node/Nixpacks build flow, or a Dockerfile can be added as a separate deployment task.
