# K2 KINSHIP — Learning Circles

K2 adds opt-in peer learning without opening an unmoderated chat surface.

## Learning circles
- Public, discoverable study groups with a topic, description and bounded capacity (2–50 members).
- A player creates a circle and becomes its owner; other players can join or leave.
- The owner cannot leave their circle in this release. Circle archival and ownership transfer are later moderation work.
- Membership identity is not exposed by public policies. The first UI reports aggregate membership only.

## Team challenges
- Circle owners can create time-bounded challenges (maximum 30 days) with a shared target number of completed curriculum steps.
- Contributions are incremented only by a database trigger on learning_step_completions, which itself is created from server-validated active play time.
- Clients cannot submit progress or rewards. Completion is based on the team's aggregate verified step completions.
- This measures curriculum participation, not mastery, attention or learning efficacy.

## Security and scope
RLS is enabled for all circle tables. No direct client write policies exist. Mutations use service-role RPCs that verify player role and circle ownership. This release excludes direct messaging, public member directories and user-generated reward balances.

## Migration
Apply 20261201100000_k2_kinship_learning_circles.sql after the K1 KNOW and learning curriculum migrations. Run supabase/tests/database/k2_kinship.test.sql with pgTAP.
