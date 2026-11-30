# GAME9K — MVP Product Specification v0.1

## 1. Product statement

GAME9K is a curated educational game platform that connects:

1. **PLAY** — a Netflix-like catalog of reviewed educational games.
2. **LEARN** — guided learning paths and transparent learning outcomes.
3. **LOYALTY** — Duolingo-inspired engagement based on demonstrated learning activity.
4. **LAUNCHPAD** — a curated path for funding development milestones tied to specific game versions.
5. **STUDIO** — developer tools for immutable builds, review, playtesting, release, and project updates.

The cultural framework is **K1 KNOW → K2 KINSHIP → K3 KREATE**:
- K1 / Individual: Knowledge, Kreativity, Kuriosity.
- K2 / Team: Kindness, Keep Promises, Kaizen.
- K3 / Future: Kinetic, Katalyst, Kingdom.

## 2. Product principles

- Curated catalog, not unrestricted user-generated publishing.
- A game is not approved solely because it is entertaining; learning claims and learning outcomes must also be reviewed.
- A public/live game version is immutable. A new upload creates a new version and never silently overwrites the live build.
- XP is earned through validated activity, not purchased and not awarded merely for leaving a game open.
- XP/loyalty records are separate from any financial/funding ledger.
- Every funding round is attached to exactly one target game version and a defined set of deliverables.
- No new funding round should proceed without transparent reporting on the prior funded milestone/version.
- Player safety, privacy, age suitability, accessibility, and moderation are release requirements.

## 3. MVP scope

### PLAY
- Curated home page and catalog.
- Browse by subject, skill, age suitability, duration, difficulty, and editorial collection.
- Search and filters.
- Game detail page with developer, current live version, age range, play duration, learning outcomes, skills, content notes, and review status.
- HTML5 game launch inside a sandboxed iframe served from an isolated content origin.
- Player rating and structured feedback after a qualifying play session.

### LEARN
- Learning paths curated by subject/skill/age band.
- A path contains ordered games and learning objectives.
- Path progress, completed games, and assessment evidence.
- Do not claim a skill is mastered solely from game completion; use an explicit assessment or evidence rule.

### LOYALTY
- XP ledger with server-authoritative awards.
- Daily and weekly quests.
- Streak state, badges, level progression, and leaderboard (opt-in / privacy-aware).
- Quest completion rules are explicit and idempotent.
- XP cannot be transferred, redeemed as cash, or used as a funding contribution in MVP.

### STUDIO
- Creator onboarding and creator profile.
- Game project CRUD and metadata.
- Upload a ZIP build into private quarantine storage using short-lived signed upload URLs.
- Automated archive inspection, safe extraction, root `index.html` validation, checksum, malware scanning, and build manifest.
- Create immutable game-version records.
- Technical preview on an isolated origin.
- Changelog and release request.
- Review status and reasoned feedback.

### LAUNCHPAD
- Public project page and version-specific funding-round page.
- Round goal, target version, scope, schedule, budget plan, risks, developer, and deliverables.
- Milestone updates with evidence and acceptance state.
- Community interest / playtest registration.
- MVP should begin with non-investment reward/support or publishing-style agreements only after applicable payment, consumer, tax, and contract review.
- Do not launch equity, revenue-share securities, token sales, or investment products as a generic website feature. Those require a separately reviewed legal structure, licensed intermediaries where applicable, jurisdiction controls, investor eligibility, disclosures, custody/payment controls, and ongoing reporting.

## 4. Roles

- **Visitor** — browse public catalog and public Launchpad pages.
- **Player** — play games, maintain profile, earn XP, join quests, submit feedback.
- **Creator** — manage own projects, upload builds, submit versions, view analytics.
- **Reviewer** — review technical, content/safety, and learning quality within assigned scope.
- **Moderator** — handle reports, user-generated content and community safety.
- **Admin** — manage roles, policy, catalog operations, and audited exceptions.
- **Service role / worker** — trusted background validation and system-only state transitions.

Elevated roles must never be self-assigned from the client.

## 5. Core workflows

### Game submission and release
1. Creator creates a game draft and supplies rights declaration, age suitability, subject, skills, learning outcomes, and content notes.
2. Creator requests a short-lived upload URL for a ZIP build in private quarantine storage.
3. Server validates ownership, file size, declared type, and allowed metadata; it creates a new immutable version record.
4. Creator uploads directly to R2 and calls completion endpoint.
5. Server verifies object existence and byte count.
6. Worker rejects unsafe archives (path traversal, symlinks, encrypted entries, zip bombs, excessive entry count/expanded size), safely extracts, scans, verifies root `index.html`, calculates checksum, and creates a manifest.
7. Technical, content/safety, and learning reviewers evaluate the version independently.
8. Approved version is previewed and playtested.
9. Authorized release service publishes the version by atomically updating the game's live-version pointer.
10. Rollback points to a prior approved immutable version.

### XP and quests
1. Player performs a qualifying action.
2. Trusted event ingestion validates session, duration, game/version, assessment or other evidence.
3. Worker creates one-time quest evidence.
4. Player claims a quest.
5. Database transaction verifies evidence, period, eligibility, and idempotency.
6. XP ledger records an append-only award.

### Version-linked Launchpad
1. Creator submits a funding project and identifies the exact game version to be delivered.
2. Game9K reviews project, developer, budget, scope, risks, rights, and previous round performance.
3. Each round defines target version, goal, dates, deliverables, and milestones.
4. Supporters can register interest or join a playtest in the initial MVP.
5. Creator posts milestone evidence and progress updates.
6. Authorized reviewer accepts, rejects, or requests remediation.
7. A subsequent round is gated on transparent prior-round reporting.
8. Any actual money movement is out of scope until legal and payment design is approved.

## 6. Quality and curation rubric

Each game must pass all required gates:

- **Technical** — load performance, browser compatibility, input/accessibility, stability, no malicious behavior, no prohibited tracking.
- **Content & safety** — rights, age rating, privacy, moderation, ads/IAP, sensitive content, safe external links.
- **Learning quality** — explicit objectives, age-appropriate pedagogy, feedback, assessment alignment, evidence of learning value.
- **Player experience** — usability, onboarding, difficulty curve, replay value, accessibility.

A game can be entertaining and still fail educational review.

## 7. MVP non-goals

- Unrestricted self-publishing.
- AI game generation.
- Crypto, tokens, bonding curves, or speculative assets.
- Custodial wallets, escrow, equity, securities, profit-share investment products.
- Public social feed without moderation.
- Native mobile apps before validating the web experience.

## 8. Success metrics

- Activation: first meaningful game session and first learning path started.
- Retention: D1/D7/D30 returning players, streak continuity, quest participation.
- Learning: assessment improvement and objective-level completion, not only play time.
- Catalog: curated game approval rate, review turnaround, crash/load failure rate.
- Creator: time from submission to review, version release frequency, creator retention.
- Launchpad: milestone delivery rate, evidence completeness, repeat support/playtest participation.

## 9. Decisions still required

- Initial target age bands and parental/guardian experience.
- Whether Game9K starts with HTML5 web games only.
- Initial subjects and learning-quality rubric.
- Whether loyalty rewards are cosmetic/access-based only in MVP.
- Launchpad's initial legal model: reward support, publishing advances, grant/sponsorship, or another reviewed structure.
- Payment provider, custody/escrow handling, refunds, tax, consumer disclosures, and disputes if money is accepted.
- Initial reviewer staffing and moderation response targets.
