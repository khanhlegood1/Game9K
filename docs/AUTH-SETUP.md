# GAME9K Supabase Auth setup

## Implemented

- Supabase SSR browser and server clients using `@supabase/ssr`.
- Email/password sign-in and signup server actions.
- Google OAuth and passwordless Magic Link server actions.
- Password recovery request and authenticated password update flow.
- PKCE callback route at `/auth/callback` with an allowlisted same-origin return path.
- Password recovery completion page at `/account/reset-password`.
- Protected `/studio` landing page; unauthenticated requests redirect to `/login`.
- Signup database trigger creates a profile and grants only the baseline `player` role.
- The service-role helper is marked `server-only`; never expose its key through a `NEXT_PUBLIC_` variable or browser bundle.

## Configure

Set these variables in `web/.env.local` and in the deployment environment:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_SITE_URL` (canonical public origin, e.g. your deployed HTTPS origin)

In Supabase Authentication > URL Configuration:
- Set Site URL to the canonical public origin.
- Add `/auth/callback` to the allowed redirect URLs for local and deployed environments.
- Enable email/password authentication.
- Keep email confirmation enabled for production.

## Important security notes

- The signup form does not accept a role. New users receive only `player`.
- Developer, reviewer and admin privileges must be granted through a separate trusted administrative process; never accept them from user metadata or browser requests.
- Server actions use the user's session and the public anon key. RLS remains the authorization boundary.
- Do not enable Google sign-in until the Google provider credentials and redirect URI are configured in Supabase.
- Do not deploy until signup, email confirmation, password login, Google OAuth, Magic Link, password recovery, logout and RLS behavior have been tested against a non-production Supabase project.
- Next.js 16 `proxy.ts` refreshes sessions with `getClaims()` and propagates rotated cookies. Protected pages and sensitive data access must still verify the user and enforce RLS/server-side authorization.
