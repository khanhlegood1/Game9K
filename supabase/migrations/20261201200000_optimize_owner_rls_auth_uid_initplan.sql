-- Avoid per-row evaluation of auth.uid() in owner-scoped SELECT policies.
-- Wrapping auth.uid() in a scalar SELECT lets PostgreSQL initialize it once
-- per statement while preserving the existing row-ownership predicates.
alter policy "Owners read own creator projects"
on public.creator_projects
using (owner_id = (select auth.uid()));

alter policy "Players read own Launchpad contributions"
on public.launchpad_contributions
using (player_id = (select auth.uid()));

alter policy "Circle members read challenge progress"
on public.learning_circle_challenge_progress
using (
  exists (
    select 1
    from public.learning_circle_challenges ch
    join public.learning_circle_members m on m.circle_id = ch.circle_id
    where ch.id = learning_circle_challenge_progress.challenge_id
      and m.player_id = (select auth.uid())
  )
);

alter policy "Players read own circle memberships"
on public.learning_circle_members
using (player_id = (select auth.uid()));

alter policy "Players read own learning enrollments"
on public.learning_path_enrollments
using (player_id = (select auth.uid()));

alter policy "Players read own learning step completions"
on public.learning_step_completions
using (player_id = (select auth.uid()));
