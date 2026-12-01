# Game9K API

Vercel Project: **Game9K API** · Root Directory: `apps/api` · Runtime: **Node.js Functions** (not Edge Runtime), Node.js 22+.

## Implemented Functions

| Endpoint | Method | Description |
|---|---|---|
| `/api/health` | GET | Runtime health check |
| `/api/loyalty/me` | GET | Authenticated loyalty summary |
| `/api/play/sessions` | POST | Start tracked game session |
| `/api/play/sessions/:sessionId/heartbeat` | POST | Record play heartbeat |
| `/api/play/sessions/:sessionId/end` | POST | End session and return XP/rewards |
| `/api/learning-paths/:pathId/enroll` | POST | Enroll player in learning path |

## Required Vercel Environment Variables

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose to browser)
- `GAME9K_WEB_ORIGIN` (exact Web origin, e.g. `https://game9k.example.com`, no trailing slash)

The Functions accept a Supabase access token in `Authorization: Bearer <access_token>` (recommended for separate Web/API domains) or the existing Supabase SSR session cookies as a compatibility fallback. The Web client must explicitly send the current access token when calling the API cross-origin; browser cookies are not assumed to be shared between Vercel hostnames. The Functions do not persist refreshed cookies; the Web app remains responsible for session refresh. CORS and mutating requests require an exact `Origin` match. Configure Preview and Production values separately.

## Migration status

The corresponding Next.js Route Handlers remain in `apps/web/src/app/api` as compatibility fallbacks. Do not remove them until the Web app uses the API origin and end-to-end tests pass. Arena, Studio, Review and upload endpoints remain to be migrated.
