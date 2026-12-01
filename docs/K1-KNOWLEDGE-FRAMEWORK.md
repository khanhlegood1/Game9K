# K1 KNOW — Knowledge Framework

K1 KNOW turns GAME9K curricula from lists of games into measurable learning programs.

## Taxonomy

The canonical hierarchy is strictly ordered:

1. **Domain** — broad subject area (for example, Mathematics).
2. **Concept** — a coherent topic within a domain (for example, Fractions).
3. **Skill** — an observable capability (for example, Compare fractions).
4. **Objective** — a measurable learner outcome with explicit success criteria.

A node is authored as a draft. Publishing requires its parent to be published; published nodes are immutable. A revision is a new node/slug rather than an in-place edit, preserving the meaning of historical curriculum mappings.

## Evidence-backed mappings

- **Game → Objective:** an admin records mapping strength (1–5) and an evidence note explaining which game mechanic/content supports the objective. Only published games and published objectives can be mapped.
- **Curriculum step → Objective:** a draft learning-path step can be linked as primary or supporting. Publishing a path freezes its step definitions and mappings.
- Mapping strength is editorial metadata, not a validated learning-effectiveness score.
- A play-session completion records participation against an active-time threshold. It does not prove mastery; objective mastery assessment is a separate future capability.

## Security

RLS is enabled on taxonomy and mapping tables. Public reads expose only published nodes and mappings attached to published games/paths. No client write policies exist. All writes use SECURITY DEFINER RPCs, restricted to service_role, and independently verify the caller's admin ID against user_roles.

## Admin workflow

1. Create a root Domain.
2. Create Concepts under published Domains.
3. Create Skills under published Concepts.
4. Create measurable Objectives under published Skills.
5. Map Objectives to published games with evidence notes.
6. Map Objectives to steps while the learning path remains a draft.

## Scope boundaries

This release implements K1 KNOW only. K2 KINSHIP (peer/community learning) and K3 KREATE (learner/creator output) remain separate product pillars and should not be represented as shipped functionality. No AI-generated taxonomy or automatic mastery claims are included.

## Migration

Apply 20261201090000_k1_knowledge_framework.sql after the existing learning-path and admin-curriculum migrations. Run supabase/tests/database/k1_knowledge_framework.test.sql with the project's pgTAP database test workflow.
