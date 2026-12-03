# Game9K API

Vercel Project: **Game9K API** · Root Directory: `apps/api` · Runtime: **Node.js Functions** (not Edge Runtime), Node.js 22.x.

The project-level `vercel.json` explicitly selects the **Other** framework preset and maps every nested `api/**/*.ts` handler to the pinned `@vercel/node@5.5.0` runtime. This is intentional: the API is a collection of Vercel Functions, not a standalone Node HTTP server with a single `main` entrypoint. Keep the Vercel project's Root Directory set to `apps/api`.

## Implemented Functions

| Endpoint | Method | Description |
|---|---|---|
| `/api/health` | GET | Runtime health check |
| `/api/loyalty/me` | GET | Authenticated loyalty summary |
| `/api/play/sessions` | POST | Start tracked game session |
| `/api/play/sessions/:sessionId/heartbeat` | POST | Record play heartbeat |
| `/api/play/sessions/:sessionId/end` | POST | End session and return XP/rewards |
| `/api/learning-paths/:pathId/enroll` | POST | Enroll player in learning path |
| `/api/arena/battles` | GET, POST | Discover open battles and create eligible battles |
| `/api/arena/battles/:battleId/sessions` | POST | Start a randomized A/B playtest and issue preview URLs |
| `/api/arena/battles/:battleId/close` | POST | Close a battle (owner/admin enforced by database RPC) |
| `/api/arena/games/:gameId/leaderboard` | GET | Bradley–Terry version rankings and uncertainty |
| `/api/arena/sessions/:sessionId/phase` | POST | Record left/right play phases |
| `/api/arena/sessions/:sessionId/vote` | POST | Submit one final A/B/tie/neither vote |

## Required Vercel Environment Variables

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose to browser)
- `GAME9K_WEB_ORIGIN` (exact Web origin, e.g. `https://game9k.example.com`, no trailing slash)
- `PREVIEW_SIGNING_SECRET` (at least 32 bytes; server-only)
- `PREVIEW_WORKER_BASE_URL` (exact HTTPS workers.dev origin printed by Wrangler after Worker deployment; no path, query or fragment)

Arena playtest session links use the same isolated-preview contract as Studio and Review: the configured `PREVIEW_WORKER_BASE_URL` workers.dev origin plus a short-lived signed token in `/p/<token>/index.html`. No `APP_BASE_DOMAIN`, `PREVIEW_BASE_DOMAIN`, custom preview hostname, or Namecheap wildcard DNS record is required. The Worker enforces the `arena` scope and rechecks the open battle/version relationship on every asset request.

The Functions accept a Supabase access token in `Authorization: Bearer <access_token>` (recommended for separate Web/API domains) or the existing Supabase SSR session cookies as a compatibility fallback. The Web client must explicitly send the current access token when calling the API cross-origin; browser cookies are not assumed to be shared between Vercel hostnames. The Functions do not persist refreshed cookies; the Web app remains responsible for session refresh. CORS and all Arena requests require an exact `Origin` match. Configure Preview and Production values separately.

## Migration status

The corresponding Next.js Route Handlers remain in `apps/web/src/app/api` as compatibility fallbacks. Do not remove them until the Web app uses the API origin and end-to-end tests pass. Studio, Review and upload endpoints remain to be migrated. The Arena Functions rely on the `playtest_arena` database migration and its RPC functions; deploying these Functions alone does not install the database schema.
