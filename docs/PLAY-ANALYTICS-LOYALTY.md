# Play Analytics & Loyalty

## Scope
This release measures platform-verified play-session activity, not arbitrary game claims. The server owns player identity, timestamps, session state, active-time calculation and XP awards. Browser payloads contain only a game ID or session ID.

## Session lifecycle
1. An authenticated player starts a session for a currently published game. The database snapshots its published version ID.
2. The browser sends a heartbeat no more frequently than every 30 seconds. The database rejects early heartbeats, ended sessions and sessions beyond 30 minutes.
3. Each accepted heartbeat credits the elapsed interval since the prior heartbeat, capped at 45 seconds. A user-triggered end may credit a final interval only when it arrives within 45 seconds of the last heartbeat; delayed end requests receive no additional time. Total active time is capped at 30 minutes.
4. A scheduled reconciliation closes sessions with no heartbeat for at least two minutes, including sessions that never received their first heartbeat. It uses the same settlement path as a normal end, so existing XP caps, quests, badges and learning-path completion triggers remain consistent. It does not credit time after the last heartbeat.
5. Sessions shorter than 60 seconds or without at least one heartbeat earn no play XP. Eligible sessions earn 1 XP per validated active minute, capped at 30 XP per session and 100 XP per UTC day.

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

### Apply and validate
Apply migrations with Supabase CLI after linking the intended project. Run database tests against a disposable local Supabase instance before production. The reconciliation migration does not apply itself to a hosted project and does not create a scheduled job automatically.

### Schedule with Supabase Cron
Enable the `pg_cron` extension for the target database, then create a five-minute job (job names are case-sensitive; scheduling the same name again updates that job):

```sql
select cron.schedule(
  'game9k-expire-stale-play-sessions',
  '*/5 * * * *',
  'select public.expire_stale_game_play_sessions(100);'
);
```

The RPC closes at most 100 stale sessions per run (hard maximum 500), returns the number closed, and skips rows locked by concurrent requests. With a five-minute schedule and a two-minute stale threshold, an abandoned session is normally reconciled within roughly two to seven minutes after its last heartbeat, subject to job/runtime delays.

Check recent executions:

```sql
select j.jobname, d.status, d.start_time, d.end_time, d.return_message
from cron.job j
join lateral (
  select status, start_time, end_time, return_message
  from cron.job_run_details
  where jobid = j.jobid
  order by start_time desc
  limit 10
) d on true
where j.jobname = 'game9k-expire-stale-play-sessions'
order by d.start_time desc;
```

For self-hosted environments without `pg_cron`, use the platform scheduler (for example, a Coolify scheduled task) to run `select public.expire_stale_game_play_sessions(100);` through a trusted PostgreSQL connection with the required execute privilege. Do not put database credentials in the repository or a client-side environment variable.

This change adds the reconciliation RPC and regression checks only. It does not enable `pg_cron`, create a hosted schedule, apply hosted migrations or deploy services.
