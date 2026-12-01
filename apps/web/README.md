# GAME9K Web App

The Next.js App Router application for PLAY, LEARN, KINSHIP, KREATE, LOYALTY, LAUNCHPAD and STUDIO. The root `index.html` remains a separate static prototype deployed by GitHub Pages.

## Requirements
- Node.js 22 and npm

## Local setup

```bash
cp .env.example .env.local
# Configure Supabase values and NEXT_PUBLIC_SITE_URL=http://localhost:3000
npm install
npm run dev
```

Run validation with `npm run typecheck`, `npm run lint` and `npm run build`.

## Implemented areas
- Supabase SSR/browser clients and email/password authentication.
- Creator Studio, private R2 upload-intent/completion APIs and immutable game versions.
- Isolated preview, review, publication and rollback flows.
- Player catalog/runtime, play sessions and Playtest Arena.
- Learning paths, K1 KNOW, K2 Kinship, K3 creator showcase and K4 Launchpad.
- Server-validated loyalty dashboard.

The existence of routes and code does not mean external infrastructure is configured or production-tested. See [Deployment Readiness](../docs/DEPLOYMENT-READINESS.md).

## Docker / Coolify

The web image is built from this directory using `Dockerfile`. It uses Next.js standalone output and serves on port 3000. The health endpoint is `GET /api/health`.

Build arguments `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_SITE_URL` are embedded into the browser bundle. Rebuild the image when these public values change. Keep all service-role and R2 credentials as runtime-only environment variables.
