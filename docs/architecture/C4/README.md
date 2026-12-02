# GAME9K — C4 Architecture

This directory documents the current GAME9K architecture using the C4 model.

## Diagrams

- [C1 — System Context](./C1-context.md)
- [C2 — Container](./C2-containers.md)
- [C3 — Components](./C3-components.md)
- [C4 — Code and critical flows](./C4-code-and-flows.md)

## Architecture decisions

1. GAME9K is currently a **modular monolith** in the Next.js Web application, with independently running ZIP inspection and preview runtimes.
2. Supabase Auth and PostgreSQL/RLS provide identity and application data.
3. Original uploads stay in a private quarantine bucket. Only inspected assets are read by the preview runtime.
4. Game builds are immutable. Publishing and rollback change the database pointer to a version; they do not overwrite build files.
5. The preview origin must be on a separate registrable domain from the authenticated application.
6. `apps/api` is a staged Node.js Functions extraction target. Most current application API routes still live in `apps/web/src/app/api`.

## Deployment status notation

The diagrams describe logical architecture, not proof that every external resource is deployed. The repository contains integration code and deployment definitions for R2, ZIP Worker and Cloudflare Preview Worker. Production R2 buckets, credentials, DNS, Worker routes/secrets, and full staging E2E have not been verified. See [Deployment Readiness](../../DEPLOYMENT-READINESS.md) and [Implementation Status](../../IMPLEMENTATION-STATUS.md).

## Shared bilingual navigation

The root layout mounts `apps/web/src/app/SiteLanguageSync.tsx`. It restores the `game9k-language` preference and synchronizes shared header navigation labels across standalone routes. The home dashboard owns the visible VI / EN switch and emits `game9k-language-change`; its own in-page navigation is rendered directly from the selected language. Creator-authored game titles, descriptions and other user content are not translated by the shared header synchronizer.

## Source of truth

- `apps/web/`
- `apps/api/`
- `worker/`
- `runtime/preview-worker/`
- `supabase/migrations/`
- `docker-compose.yml`
