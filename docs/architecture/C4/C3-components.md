# C3 — Component Diagrams

C3 expands the main containers into their logical components. Component boundaries below follow the current repository and documented responsibilities; they are not a claim that every concern is already a separately packaged module.

## C3.1 — Web application

```mermaid
flowchart TB
  subgraph Web["apps/web — Next.js application"]
    Router["App Router / page composition"]
    AuthUI["Authentication UI<br/>Signup · Login · OAuth · Recovery"]
    Play["PLAY<br/>Catalog · game detail · playback"]
    Learn["LEARN<br/>Paths · enrollment · progress"]
    Community["KINSHIP / KREATE / ARENA<br/>Circles · showcase · A/B playtest"]
    Loyalty["LOYALTY<br/>Quest evidence · XP claims · profile"]
    Launchpad["LAUNCHPAD<br/>Programs · milestones · evidence"]
    Studio["STUDIO<br/>Game CRUD · upload · versions"]
    Review["Review / Release<br/>Review · approve · publish · rollback"]
    Admin["Admin<br/>Roles · moderation · curriculum · operations"]
    ApiRoutes["Server API routes<br/>Input validation · authz · orchestration"]
    SupabaseLayer["Supabase clients<br/>Browser · SSR · privileged server"]
    R2Layer["R2 integration<br/>Presigned upload / object operations"]
    Capability["Preview capability issuer<br/>Scoped short-lived HMAC URL"]
  end

  Router --> AuthUI
  Router --> Play
  Router --> Learn
  Router --> Community
  Router --> Loyalty
  Router --> Launchpad
  Router --> Studio
  Router --> Review
  Router --> Admin
  AuthUI --> ApiRoutes
  Studio --> ApiRoutes
  Review --> ApiRoutes
  Loyalty --> ApiRoutes
  Play --> ApiRoutes
  Learn --> ApiRoutes
  Community --> ApiRoutes
  Launchpad --> ApiRoutes
  Admin --> ApiRoutes
  ApiRoutes --> SupabaseLayer
  ApiRoutes --> R2Layer
  ApiRoutes --> Capability
```

## C3.2 — ZIP inspection worker

```mermaid
flowchart TB
  subgraph Worker["worker/ — ZIP inspection process"]
    Poller["Job poller"]
    Claim["Claim / lease upload job"]
    Fetch["Download quarantined ZIP"]
    Archive["Archive validation<br/>Entry count · size · path · ratio"]
    Extract["Safe extraction"]
    Integrity["Manifest and SHA-256 metadata"]
    Scan["Malware scanner adapter"]
    Persist["Write inspected objects"]
    Complete["Persist preview_ready and inspection report"]
    Reject["Fail closed / reject build"]
  end
  DB[("Supabase PostgreSQL")]
  Raw[("R2 quarantine")]
  Scanner["ClamAV daemon"]
  Clean[("R2 inspected")]

  Poller --> Claim
  Claim <-->|"Claim job / lease"| DB
  Claim --> Fetch
  Fetch <-->|"ZIP object"| Raw
  Fetch --> Archive
  Archive -->|"Valid"| Extract
  Archive -->|"Invalid"| Reject
  Extract --> Integrity --> Scan
  Scan <-->|"Scan extracted files"| Scanner
  Scan -->|"Clean"| Persist
  Scan -->|"Infected / unavailable"| Reject
  Persist --> Clean
  Persist --> Complete
  Complete -->|"Status + manifest + checksum"| DB
  Reject -->|"Failure status / reason"| DB
```

## C3.3 — Preview runtime

```mermaid
flowchart TB
  Issuer["Web API capability issuer"]
  Browser["Browser sandboxed iframe"]
  Worker["Cloudflare Preview Worker"]
  Host["Hostname capability parser"]
  Hmac["HMAC signature + expiry + scope verifier"]
  State["Supabase lifecycle authorization"]
  Object["Private inspected R2 binding"]
  Response["Asset response<br/>CSP · no-store · no-referrer"]

  Issuer -->|"Short-lived scope-bound URL"| Browser
  Browser -->|"GET / HEAD"| Worker
  Worker --> Host --> Hmac
  Hmac -->|"Valid"| State
  State -->|"Authorized current state"| Object
  Object --> Response --> Browser
```

## Important component contracts

- API routes authenticate the session and independently authorize roles and ownership before privileged operations.
- Supabase RLS protects client-accessible data; privileged server operations use server-only credentials.
- ZIP worker writes inspected assets only after archive validation and successful malware scan.
- Preview Worker checks capability and current lifecycle state on every asset request; it does not trust a previously successful page load.
- The player capability is bound to the currently published version pointer; a publication change revokes access to the previous version for new requests.
