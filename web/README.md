# GAME9K Web App (migration foundation)

This directory contains the first Next.js App Router foundation. The existing root `index.html` and GitHub Pages workflow are intentionally preserved during migration, so the current static site is not disrupted.

## Requirements

- Node.js 20.9+
- npm

## Run locally

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000.

## Checks

```bash
npm run typecheck
npm run lint
npm run build
```

## Current scope

- Next.js 16 + React 19 + TypeScript strict mode.
- Responsive GAME9K landing shell with PLAY, LEARN, LOYALTY, LAUNCHPAD and STUDIO navigation anchors.
- Product culture K1 KNOW → K2 KINSHIP → K3 KREATE.

This is a frontend foundation only. Authentication, Supabase data access, R2 upload, game execution, review queues, XP ledger and Launchpad payment flows are not implemented here.
