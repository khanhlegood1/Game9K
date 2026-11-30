# GAME9K Playtest Arena

## Player flow

1. A developer selects two inspected immutable builds for the same game and creates an open battle.
2. A signed-in player enters once. The database randomly assigns the two versions to the first and second positions.
3. The player starts and completes the first build, then starts and completes the second build. Start/completion timestamps are generated server-side; each phase must last at least five seconds.
4. The player submits one vote: first build, second build, tie, or neither. Optional feedback is capped at 2,000 characters.
5. A unique constraint on `(battle_id, player_id)` prevents repeat sessions and votes. Player IDs and raw votes have no direct client RLS policies and are not returned by discovery APIs.

## Creator controls

The Studio game page can create a battle from two inspected builds and lists active battles for that game. The owner or an admin can close a battle. Closing it prevents new sessions and revokes arena preview access at the isolated preview Worker. Battles are also closed automatically if either build enters a non-playtestable status, such as human review, rejection or quarantine.

## Preview isolation

Arena preview URLs are short-lived, HMAC-signed host capabilities using the `a` scope label. The Worker accepts an arena capability only while the version is part of an open battle for that game. Arena tokens allow versions in `preview_ready`, `approved`, `published`, or `superseded`; they do not allow versions currently in human review. Assets remain on the isolated preview origin and are served from the private inspected-build bucket.

## Ranking model

The leaderboard uses an iterative Bradley–Terry maximum-likelihood approximation over pairwise comparisons. Left/right votes are mapped back to the underlying version IDs using the randomized session assignment. Ties contribute half a win to each version; “neither” is retained in vote totals but excluded from preference fitting. Scores are relative within a game's observed comparison graph and are not absolute quality or safety scores. Comparisons, wins, ties and losses are shown beside each rating. The UI also shows an approximate 95% rating range using a diagonal-information standard-error approximation; it is a directional uncertainty indicator, not a full covariance-adjusted confidence interval.

## Privacy and anti-abuse boundaries

- Player identities are stored server-side for uniqueness and abuse prevention, never disclosed to other players.
- One account gets one session and one vote per battle.
- Votes require both phases to be completed and each phase to last at least five seconds according to server timestamps.
- The client cannot choose its own left/right assignment or submit actor IDs.
- This MVP does not claim device-level fraud prevention, bot detection, or robust Sybil resistance. Account-level uniqueness is not equivalent to one-human-one-vote.
- Session events record phase starts and completions only; deeper gameplay analytics should be added through a reviewed event schema rather than accepting arbitrary client payloads.

## Database and deployment

Apply `supabase/migrations/20261201050000_playtest_arena.sql` after the previous migrations. Run `supabase test db` to execute the pgTAP checks in `supabase/tests/database/playtest_arena.test.sql`. Deploy the updated `runtime/preview-worker` and configure its existing private R2 binding, Supabase service-role secret, preview signing secret, wildcard DNS and exact parent origins.

The GitHub CI validates application types/build and Worker capability tests; it does not apply migrations or verify a live Supabase/R2 environment.
