# GAME9K Player Runtime & Discovery Portal

## Player-facing routes
- `/games`: published catalogue with text search and category filter.
- `/games/[slug]`: published game detail, learning objectives, age rating and current release.
- `/games/[slug]/play`: isolated iframe player for the exact live version.
- `/api/games/[slug]/play`: capability and optional play-session endpoint for future client-side launch flows.

## Publication boundary
The server resolves the game's current `published_version_id` and confirms the referenced version belongs to the game and has status `published`. The player capability is signed for that exact game/version. The Worker checks the signature and re-reads publication state on every asset request; only the currently published pointer is playable. A later release or rollback invalidates old player capabilities.

## Runtime capability
Player tokens use a separate `l` hostname scope. The published build is served from the private inspected R2 bucket through the isolated preview Worker. Player capability expiry is 30 minutes; developer/reviewer/Arena capabilities retain their existing scope and expiry rules. The iframe uses a restrictive sandbox and cannot navigate the top-level page.

## Play analytics
Authenticated players receive a server-created play session tied to the live version. The player page sends heartbeats only after the iframe loads; session end is submitted on page exit. Guests can play without an account but do not earn XP. Server-calculated XP remains subject to the loyalty engine's minimum duration and daily cap.

The current heartbeat system measures platform activity, not actual attention, level completion or learning mastery. Do not represent it as proof of educational outcomes.

## Operational setup
- Route `*.preview.game9k.com/*` to the isolated preview Worker with its private R2 binding.
- Configure `PREVIEW_PARENT_ORIGINS` with exact production/staging app origins that are allowed to embed the player.
- Keep `game9k-inspected` private and do not expose direct R2 URLs.
- No migration is required for this portal feature. Deploy the Worker and web app after reviewing the PR.
