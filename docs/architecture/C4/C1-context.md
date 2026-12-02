# C1 — System Context

GAME9K is an educational HTML5 game platform. Players discover reviewed games and learning paths; developers submit immutable builds; reviewers and admins manage quality, safety and publication.

```mermaid
flowchart TB
  Player["Player<br/>Discovers games, plays, learns, earns validated XP"]
  Developer["Developer<br/>Creates games and submits builds"]
  Reviewer["Reviewer / Admin<br/>Reviews, moderates and publishes"]
  Game9K["GAME9K<br/>Curated educational HTML5 game platform"]

  Supabase["Supabase<br/>Authentication and PostgreSQL"]
  R2["Cloudflare R2<br/>Private game object storage"]
  Preview["Cloudflare Worker<br/>Isolated game delivery"]
  Vercel["Vercel / Node.js host<br/>Application runtime"]
  GitHub["GitHub Actions<br/>Build, test and validation"]

  Player -->|"Browse, play, learn, participate"| Game9K
  Developer -->|"Create, upload, preview, submit"| Game9K
  Reviewer -->|"Review, approve, reject, moderate"| Game9K
  Game9K <-->|"Identity, sessions, queries, RLS"| Supabase
  Game9K -->|"Presigned upload and server object access"| R2
  Game9K -->|"Issue short-lived capability"| Preview
  Preview -->|"Read inspected assets"| R2
  Vercel -->|"Hosts Web application"| Game9K
  GitHub -->|"Validates repository changes"| Game9K
```

## External actors and systems

| Element | Interaction |
|---|---|
| Player | Uses PLAY, LEARN, KINSHIP, KREATE, LOYALTY and game playback |
| Developer | Creates game metadata, uploads ZIP builds and requests review |
| Reviewer / Admin | Reviews technical/content/learning quality, moderates and publishes |
| Supabase | Authentication, PostgreSQL, RLS and trusted server-side operations |
| Cloudflare R2 | Private quarantine and inspected game assets |
| Cloudflare Preview Worker | Verifies capability and serves game assets on a dedicated origin |
| Vercel / Node.js host | Runs the Next.js Web application and staged API Functions |
| GitHub Actions | Runs typecheck, lint, build, database, worker, runtime and Docker validation |

## Trust boundaries

- Browser clients are untrusted. Authorization and XP issuance are enforced server-side.
- Uploaded ZIP content is untrusted until inspection and malware scanning succeed.
- Game code executes on a separate preview site in a restrictive sandboxed iframe.
- Service-role keys, R2 credentials and preview signing secrets remain server-side.
