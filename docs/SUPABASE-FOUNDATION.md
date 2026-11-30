# Supabase foundation

## Scope

The initial migration establishes profiles, server-managed role assignments, curated games, immutable game-version records and review decisions. Row Level Security is enabled on every table.

This is a schema/security baseline, not a complete upload or release implementation. The client cannot create or mutate versions, assign roles, write review decisions, publish games or change a live-version pointer. Those transitions must be implemented in trusted server/worker code after authorization and validation.

## Apply locally

1. Install the Supabase CLI and Docker.
2. From the repository root, run `supabase init` only if the project does not already have a Supabase configuration.
3. Link the intended project with `supabase link --project-ref YOUR_PROJECT_REF`.
4. Review the migration, then run `supabase db push`.

Do not commit access tokens, database passwords, service-role keys or production secrets.

## Environment

Copy `.env.example` to `.env.local` for local development. The public anon key is designed for browser exposure and is constrained by RLS. A service-role key is deliberately not included: add it only to a server deployment secret store when trusted server operations are implemented. Never prefix it with `NEXT_PUBLIC_`.

## Security notes

- Role assignments are read-only to authenticated clients.
- The initial signup/profile bootstrap is intentionally not automated yet; add a server-controlled trigger or signup callback with tests before enabling registration.
- The owner update policy keeps a game in draft/rejected and prevents client changes to the published pointer.
- Game version rows and review decisions have no client write policies.
- Storage buckets and R2 credentials are not configured by this migration.
- Review gates, atomic publish, rollback and worker/service-role operations remain follow-up work.
