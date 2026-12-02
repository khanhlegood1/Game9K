# C4 — Code-Level View and Critical Flows

C4 Level 4 is useful for selected high-risk components rather than every source file. This document shows the principal code responsibilities and the security-sensitive sequence.

## C4.1 — Upload API collaboration

Relevant implementation: `apps/web/src/app/api/studio/games/[gameId]/uploads/route.ts`.

```mermaid
sequenceDiagram
  actor Developer
  participant Route as Upload API Route
  participant Session as Supabase SSR Client
  participant Admin as Supabase Admin Client
  participant Quota as consume_game_upload_quota()
  participant Intent as create_game_upload_intent()
  participant R2 as Private R2

  Developer->>Route: POST filename + size
  Route->>Route: Validate same-origin request and input
  Route->>Session: Read authenticated user
  Session-->>Route: User identity
  Route->>Session: Check developer/admin role and game ownership
  Session-->>Route: Authorization result
  Route->>Admin: Consume upload quota
  Admin->>Quota: Per-owner quota RPC
  Quota-->>Admin: Allowed / denial + retry-after
  Admin-->>Route: Quota result
  Route->>Intent: Create immutable version/upload intent
  Intent-->>Route: version ID + object key + expiry
  Route->>R2: Sign PUT URL
  Route-->>Developer: Presigned URL + required headers
  Developer->>R2: Upload ZIP bytes
```

The upload route checks same-origin, authenticated identity, developer/admin role, game ownership, accepted game state, ZIP filename/size and per-owner quota before creating an upload intent. The service-role client is server-side only. The route returns a presigned PUT URL; it does not stream untrusted ZIP bytes through the Next.js server.

## C4.2 — End-to-end build lifecycle

```mermaid
sequenceDiagram
  actor Developer
  participant Web as GAME9K Web
  participant DB as Supabase PostgreSQL
  participant Raw as R2 quarantine
  participant Worker as ZIP worker
  participant AV as ClamAV
  participant Clean as R2 inspected
  participant Preview as Preview Worker
  actor Reviewer

  Developer->>Web: Create upload intent
  Web->>DB: Authorize + quota + immutable version record
  Web-->>Developer: Presigned upload URL
  Developer->>Raw: PUT ZIP
  Worker->>DB: Claim upload job
  Worker->>Raw: Download ZIP
  Worker->>Worker: Validate paths, entries, size and compression ratio
  Worker->>Worker: Safely extract and calculate checksums
  Worker->>AV: Scan extracted files
  alt Scan clean
    Worker->>Clean: Write inspected assets
    Worker->>DB: Persist manifest and preview_ready
    Developer->>Web: Request developer preview
    Web->>DB: Check role, ownership and version status
    Web-->>Developer: Short-lived signed capability URL
    Developer->>Preview: Load game assets
    Preview->>DB: Recheck capability and lifecycle state
    Preview->>Clean: Read requested assets
    Reviewer->>Web: Review and submit decision
    Web->>DB: Record review decision
    Web->>DB: Publish after required approvals
    Note over DB: Atomically update games.published_version_id
  else Invalid / infected / scanner unavailable
    Worker->>DB: Fail closed; persist failure state
  end
```

## C4.3 — Release and rollback invariant

```mermaid
flowchart TD
  A["Immutable game version"]
  B["Technical validation and malware scan passed"]
  C["Required content / learning / review approvals"]
  D["Publish transaction"]
  E["Update games.published_version_id"]
  F["Player capability checks published status and pointer"]
  G["Rollback transaction"]
  H["Point to a prior approved version"]

  A --> B --> C --> D --> E --> F
  E --> G --> H
```

**Invariant:** a live build is never overwritten by an upload. New builds receive new immutable version records and object prefixes. Publish and rollback change the database pointer only.

## C4.4 — Preview authorization rules

| Scope | Issuer-side authorization | Worker-side recheck |
|---|---|---|
| Developer | Developer/admin, game owner, version `preview_ready` | Version remains `preview_ready` |
| Reviewer | Reviewer/admin, not game owner, version `in_review` | Version remains `in_review` |
| Arena | Eligible battle and version | Version remains eligible and an open battle still includes it |
| Player | Published game/version | Version remains published and equals current `published_version_id` |

The iframe uses `sandbox="allow-scripts"`. The preview host must use a separate registrable domain from the authenticated app. This is browser-origin isolation, not a complete hostile-code execution sandbox.

## C4.5 — Current source layout

```text
apps/web/src/app/
  api/                  # Current Next.js server API routes
  games/                # Public catalog, detail and play routes
  learn/                # Learning paths and learner progress
  arena/                # Playtest discovery and A/B sessions
  studio/               # Developer dashboard and game management
  review/                # Reviewer workflow
  admin/                # Administrative surfaces
  HomeDashboard.tsx     # Main dashboard and in-page navigation

apps/api/               # Node.js Functions extraction target (staged)
worker/                 # ZIP inspection process
runtime/preview-worker/ # Isolated Cloudflare Worker
supabase/
  migrations/
  tests/
```

The component/API extraction is intentionally staged: do not treat `apps/api` as the only API boundary until routes have actually moved and callers have been migrated.
