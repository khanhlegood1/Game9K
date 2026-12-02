# Theme9K design compliance — Hum

## Scope

This change consolidates the approved Hum theme foundations and adds a small CI guardrail. It does not claim that the whole application passes every Theme9K gate.

Reference system: [Theme9K](https://github.com/khanhlegood2/Theme9K), especially the Hallmark skill, Hum theme and gate catalogue.

## Implemented

- `apps/web/src/app/design-tokens.css` is the shared source of truth for Hum colour, typography, radius, surface and motion tokens.
- The root layout loads the shared tokens after the legacy global stylesheet, so the Hum palette and body foundation take precedence at application scope.
- Global foundations include horizontal overflow clipping, visible keyboard focus, and reduced-motion handling.
- `hum-material.css` now owns route/component styling rather than duplicating the global token and reset layer.
- `npm run design:check` verifies the shared token contract and key accessibility/motion safeguards in Web CI.

## Remaining compliance work

The legacy dark colour-scheme declaration has been removed from the global root so the Hum light palette is authoritative. The Studio process hero, mark and pipeline surfaces now use shared Hum colour, radius and shadow tokens instead of local hex literals. Other older route stylesheets still contain literal colours, gradients and typography declarations; they remain separate remediation work because selectors overlap and need rendered regression checks.

The following Theme9K checks remain unverified or incomplete:

- Full static gate coverage equivalent to Theme9K `sloplint`, including gate 48 (all colour/font literals tokenized), gate 20 (stamp on every CSS source), and the house rules 54/58/63/67.
- Rendered overflow and layout checks at 320, 375, 768, 1024, 1440 and 1920px.
- Computed contrast for text, controls, borders and focus rings in all component states.
- Hero first-screen composition at 1280×800, screen text budget, and card nesting across all routes.
- Emoji/icon and decorative metadata review on every route.

## Verification boundary

The new Node guardrail is a targeted regression check, not a replacement for Theme9K's full `sloplint --render` and human render/judgement pass. Vercel Preview must be available to complete visual verification. No production deployment or database change is part of this work.
