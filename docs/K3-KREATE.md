# K3 KREATE — Creator Project Showcase

K3 turns learning outcomes into small, reviewable portfolio artifacts.

## Learner workflow
- Create a project draft with title, summary, HTTPS demo link and optional HTTPS repository link.
- Link each project to one published K1 measurable objective.
- Optionally associate a project with a K2 learning circle; the creator must be a current member.
- Publish to the public Showcase, or archive it later.
- Public project pages show the linked objective and structured peer feedback.

## Peer feedback
Feedback is limited to **helpful**, **question**, or **suggestion**. One feedback record per player per project; the author cannot review their own project. Authors can disable feedback. This is a bounded feedback surface, not direct messaging or an open comment thread.

## Safety and privacy
- External links are HTTPS-only and rendered as ordinary links; GAME9K does not embed arbitrary third-party content.
- No arbitrary file upload, public profile/member directory, direct messages, or client-managed reputation.
- Mutations require a signed-in player and are revalidated by service-role RPCs.
- Public discovery exposes published project metadata and feedback only.

## Migration
Apply `20261201110000_k3_creator_project_showcase.sql` after K1 and K2 migrations. Run `supabase/tests/database/k3_creator_project_showcase.test.sql` with pgTAP. Migration and database tests have not been run against a hosted Supabase project by this PR.
