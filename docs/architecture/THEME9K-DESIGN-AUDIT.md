# Theme9K design compliance — Hum

## Scope

Game9K uses the Hum theme from [Theme9K](https://github.com/khanhlegood2/Theme9K), including its Hallmark skill, Hum reference and gate catalogue. This audit records implemented static guardrails separately from checks that still require a rendered browser review. A passing static check is not a claim that every Theme9K gate has passed.

## Implemented foundations

- `apps/web/src/app/design-tokens.css` is the shared source of truth for Hum colour, typography, radius, surface and motion tokens.
- The root layout imports the shared tokens and global stylesheet.
- Global foundations include horizontal overflow clipping, visible keyboard focus and reduced-motion handling.
- Route stylesheets use the shared Hum palette; legacy dark surfaces and decorative glow treatments have been progressively removed.
- The shared CSS sources carry the Game9K / Hallmark Hum and `Critique:` stamps.

## Static CI guardrails currently enforced

`npm run design:check` runs `apps/web/scripts/check-theme9k.mjs` in Web CI. It recursively scans CSS under `src/app` and currently enforces:

- Required shared Hum tokens and root stylesheet imports.
- Horizontal overflow guard, visible `:focus-visible` styling and reduced-motion fallback.
- No `transition: all`, radial gradients or blur/backdrop-blur effects.
- No raw HEX/RGB/HSL colour literals or absolute white/black colour declarations in app CSS.
- Small labels use sentence case and no more than `0.03em` letter spacing (Theme9K house rule 67).
- Every app CSS file contains the Game9K and `Critique:` stamp.

The current static CSS audit has passed across all 15 app CSS files. This confirms those specific source-level rules only; it does not establish rendered contrast, layout correctness or complete compliance with the upstream Theme9K `sloplint` catalogue.

## Remaining verification work

The following checks still require a rendered application and should be completed before declaring the visual audit finished:

- Responsive layout and horizontal-overflow inspection at 320, 375, 768, 1024, 1440 and 1920px on the key public, learning, creator and admin routes.
- Computed contrast for body text, muted text, links, buttons, borders, status states, form controls and keyboard focus in their relevant states.
- First-screen composition at 1280×800, content density, heading wrapping and card nesting across routes.
- Review of icon consistency, emoji usage and decorative metadata.
- A full upstream Theme9K Hallmark/sloplint review, including gates not covered by the local checker (for example content density and metadata conventions).

## Verification boundary

The local Node guardrail is a targeted regression check, not a replacement for Theme9K's full `sloplint --render` and human render/judgement pass. Rendered verification requires an accessible Vercel Preview or equivalent local browser environment. No production deployment, hosted database migration or infrastructure change is part of this audit.
