# GAME9K Supabase Auth setup

## Implemented

- Supabase SSR browser and server clients using `@supabase/ssr`.
- Email/password sign-in and signup server actions.
- PKCE email callback route at `/auth/callback`.
- Protected `/studio` landing page; unauthenticated requests redirect to `/login`.
- Signup database trigger creates a profile and grants only the baseline `player` role.
- No service-role key is used by the web app.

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
- Do not deploy until the database migrations have been applied and signup, email confirmation, login, logout and RLS behavior have been tested against a non-production Supabase project.
- This milestone does not implement a session-refresh proxy/middleware. If protected routes expand beyond the Studio server-rendered gate, add and test the Next.js 16 proxy-based refresh flow before relying on client-side session state.
