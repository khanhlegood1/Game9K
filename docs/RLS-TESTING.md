# RLS regression tests

The SQL regression suite lives in `supabase/tests/database` and uses pgTAP.

## Run

1. Install the Supabase CLI and Docker.
2. From the repository root, run `supabase init` only if the repository does not already contain `supabase/config.toml`.
3. Start the local stack with `supabase start`.
4. Apply local migrations and execute the tests with `supabase test db`.

The test file `rls_baseline.test.sql` checks that RLS is enabled on all five application tables, verifies the expected owner/public read policies, and guards against client-side write policies on role assignments, game versions and review decisions.

These are catalog-level regression checks for the current policy contract. They do not replace behavioral tests with separate anon, player, developer and reviewer JWTs, nor do they prove that a deployed Supabase project has received the migrations. Add those behavioral tests before enabling public registration or creator uploads.

Never run migrations against production as part of an unreviewed test workflow. Do not commit database passwords, access tokens or service-role keys.
