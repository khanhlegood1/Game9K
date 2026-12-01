# Play Analytics & Loyalty

## Scope
This release measures platform-verified play-session activity, not arbitrary game claims. The server owns player identity, timestamps, session state, active-time calculation and XP awards. Browser payloads contain only a game ID or session ID.

## Session lifecycle
1. An authenticated player starts a session for a currently published game. The database snapshots its published version ID.
2. The browser sends a heartbeat no more frequently than every 30 seconds. The database rejects early heartbeats, ended sessions and sessions beyond 30 minutes.
3. Each accepted heartbeat credits the elapsed interval since the prior heartbeat, capped at 45 seconds. The final interval at session end is also capped at 45 seconds; a session with no heartbeat receives no active-time credit. Total active time is capped at 30 minutes.
4. Sessions shorter than 60 seconds or without at least one heartbeat earn no play XP. Eligible sessions earn 1 XP per validated active minute, capped at 30 XP per session and 100 XP per UTC day.
5. Daily quests progress from server-calculated sessions/minutes. Badges are awarded from aggregate server activity.

## Trust boundaries and limitations
- No client-supplied XP, user ID, event timestamp, score or completion claim is accepted.
- RPCs are executable only by service_role; all loyalty tables have RLS enabled and no direct client policies.
- Heartbeats are evidence of platform activity, not proof of attention, gameplay skill, level completion or learning mastery. Each heartbeat interval is capped at 45 seconds, so long gaps caused by an idle/background tab are not credited in full. A modified client can still automate heartbeats; do not market these rewards as verified educational outcomes.
- A later game SDK may submit signed, version-scoped structured events for level completion and learning checkpoints. Do not trust arbitrary iframe postMessage events without exact origin/source checks and server verification.
- Daily activity and quest dates use UTC in this release. Locale/timezone-aware day boundaries are follow-up work.
- XP daily cap is shared by play and quest rewards.

## API
- POST /api/play/sessions with { gameId } — start session.
- POST /api/play/sessions/[sessionId]/heartbeat — record heartbeat.
- POST /api/play/sessions/[sessionId]/end — close session and return server-calculated rewards.
- GET /api/loyalty/me — authenticated summary, daily activity, quest progress and badges.

## Operations
Apply the migration with Supabase CLI after linking the intended project. Run database tests against a disposable local Supabase instance before production. This PR does not apply migrations or deploy services.
