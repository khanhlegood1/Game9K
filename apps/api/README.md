# Game9K API

Vercel Project: **Game9K API**  
Root Directory: `apps/api`  
Runtime: **Vercel Node.js Functions** (not Edge Runtime).

## Current scaffold

- `api/health.ts` exposes `GET /api/health` as a Node.js Function.
- Node.js 22 or newer is expected.
- No Edge Runtime configuration is present.

## Staged API extraction

The existing product API handlers currently live in `apps/web/src/app/api` as Next.js Route Handlers and continue to serve the Web app. They must be migrated endpoint-by-endpoint into this project, then the Web client must be switched to the configured API origin before the duplicated Web handlers are removed. This scaffold deliberately does not pretend that migration is complete.

Configure the Web app with an API base URL only when endpoint migration and CORS policy are ready. Keep Supabase service-role and other secrets in this Vercel project's server-only Environment Variables.
