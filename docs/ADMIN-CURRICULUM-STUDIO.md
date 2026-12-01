# Admin Curriculum Studio

## Routes
- \`/admin/curriculum\`: list draft and published learning paths; shows the count of published games eligible for curriculum steps.
- \`/admin/curriculum/new\`: create a draft path.
- \`/admin/curriculum/[pathId]\`: edit a draft, reorder steps, and publish it.

The Studio link is shown in the authenticated creator workspace only to accounts with the \`admin\` role.

## Authoring workflow
1. Enter title, slug, topic, description, and difficulty.
2. Add 1–30 ordered steps. Each step links to one currently published game and includes a step title, objective, and minimum active-play duration (1–30 minutes).
3. Save draft. The server calls the service-role-only \`admin_save_learning_path\` RPC, which checks the caller's admin role, validates fields, locks draft paths, replaces steps atomically, and rejects games that are not currently published.
4. Publish. \`admin_publish_learning_path\` verifies admin role, non-empty steps, and that every linked game remains published before changing status.

## Publication and revision policy
Published paths are immutable. This preserves the meaning of learner progress against the exact ordered curriculum that was enrolled in. To revise a published path, create a new draft with a new slug. Existing published paths remain available for learners and historical progress.

## Security
- Admin pages verify the signed-in user's \`admin\` role before using the service-role client.
- Server actions repeat the role check; browser-supplied role flags are never trusted.
- Database authoring functions independently verify the admin role and are executable only by \`service_role\`.
- Player-facing progress writes remain database-triggered from validated play-session completion.
- No client-side CRUD policies are added to curriculum tables.

## Deployment
Apply \`20261201080000_admin_curriculum_studio.sql\` after \`20261201070000_admin_curriculum_studio.sql\`? No: apply it after \`20261201070000_learning_paths_curriculum.sql\` (the migration number is 080000). Then deploy the web application. pgTAP assertions are included in \`supabase/tests/database/admin_curriculum_studio.test.sql\`; they require the repository's Supabase test environment.
