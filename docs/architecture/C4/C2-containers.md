# C2 — Container Diagram

```mermaid
flowchart TB
  subgraph Clients["Browser clients"]
    Player["Player browser"]
    Creator["Developer browser"]
    Staff["Reviewer / Admin browser"]
  end

  subgraph App["Application and delivery"]
    Web["GAME9K Web<br/>Next.js 16 · React 19 · TypeScript<br/>UI + current server API routes"]
    Api["GAME9K API<br/>Node.js Functions<br/>Staged extraction target"]
    Preview["Preview Worker<br/>Cloudflare Worker<br/>HMAC capability · CSP · asset delivery"]
    GameFrame["Game iframe<br/>Separate registrable domain<br/>sandbox=allow-scripts"]
  end

  subgraph Data["Identity and data"]
    Auth["Supabase Auth<br/>Session and identity"]
    DB[("Supabase PostgreSQL<br/>RLS · games · versions · learning · XP · review")]
  end

  subgraph Processing["Asynchronous processing"]
    ZipWorker["ZIP inspection worker<br/>Node.js 22 · persistent container"]
    ClamAV["ClamAV daemon"]
  end

  subgraph Objects["Private object storage"]
    Quarantine[("R2 quarantine bucket<br/>Original ZIPs")]
    Inspected[("R2 inspected bucket<br/>Validated extracted files")]
  end

  Player --> Web
  Creator --> Web
  Staff --> Web
  Web <-->|"Auth / SSR / data access"| Auth
  Web <-->|"Queries / RPC / RLS"| DB
  Api <-->|"Server-side data operations"| DB
  Web -->|"Presigned PUT URL"| Quarantine
  ZipWorker <-->|"Claim job / persist status"| DB
  ZipWorker -->|"Download source ZIP"| Quarantine
  ZipWorker <-->|"Scan"| ClamAV
  ZipWorker -->|"Write only after successful inspection"| Inspected
  Web -->|"Issue scoped signed capability"| Preview
  Preview -->|"Recheck version, owner, publication or battle state"| DB
  Preview -->|"Read inspected objects"| Inspected
  Preview --> GameFrame
```

## Container catalogue

| Container | Runtime | Responsibility |
|---|---|---|
| Web | Next.js 16 / Node.js 22 | Public portal, learning/community/studio/admin UI and current API routes |
| API | Vercel Node.js Functions | Future extraction boundary; not yet the sole API host |
| Auth | Supabase Auth | Email/OAuth identity and session lifecycle |
| Database | Supabase PostgreSQL | Game lifecycle, roles, learning, XP, reviews, Arena and Launchpad metadata |
| ZIP worker | Persistent Node.js 22 container | Claims upload jobs, validates archives, extracts safely, scans and writes inspected assets |
| ClamAV | ClamAV daemon | Malware scanning; production worker is configured to fail closed if scanning is unavailable |
| R2 quarantine | Private object bucket | Raw uploaded ZIP files |
| R2 inspected | Private object bucket | Validated extracted game files |
| Preview Worker | Cloudflare Worker | Capability validation, lifecycle rechecks and secure asset responses |
| Game iframe | Browser sandbox | Executes submitted HTML5 game code away from the authenticated app origin |

## Deployment notes

- Vercel Web root: `apps/web`.
- Vercel API root: `apps/api`, Node.js Functions (staged).
- Docker Compose defines Web, ZIP worker and ClamAV services for Coolify-style deployment.
- Preview Worker is deployed separately from `runtime/preview-worker`.
- GitHub Pages publishes only the root static prototype, not the Next.js application.
- External Cloudflare and production hosting configuration remains an operational prerequisite; see deployment readiness docs.
