# Implementation Plan: Wire the new UI into the app

**Branch**: `012-ui-redesign` | **Date**: 2026-12-11 | **Spec**: `specs/012-ui-redesign/spec.md`
**Reference boards**: https://claude.ai/artifact/TtYPfxP1mLgxgMCpmznE4b (G–W, version 16); local sources in
`.design-drafts/project/*.dc.html`.

## Summary

Reskin in place: change token values once (globals `@theme`), make `scout.css` alias them, add Lexend/Figtree/JetBrains
Mono, restyle the two button/tile idioms (`.btn`, `.ks` rules) to the chunky shape, then walk each screen against its
board. Small new code only where the boards add behaviour: event-tab number keys, the ASCII planet header, tier icons,
per-award colors, the lavender EPA chip. Same routes, data and gating.

## Technical Context

**Language/Version**: TypeScript 5, Next 16 (app router), React 19, Tailwind v4
**Primary Dependencies**: none new (`next/font/google` for fonts, `thinking-orbs` already installed)
**Storage**: none; no schema changes
**Testing**: `npm test` (`node --test tests/*.test.ts`), `npm run typecheck`, `scripts/shots.mjs` (headless Chrome, 1440×900 + 390×844, fails on horizontal scroll)
**Target Platform**: desktop browser, tablet (match scouting), phone (pit scouting, tab bar)
**Constraints**: dark-only; contrast ≥ 4.5:1; 44 px touch targets on field screens; ASCII art static under reduced motion
**Scale/Scope**: ~17 screens, `scout.css` 54K, ~35 `action`/`btn-primary` call sites, 4 `epaColor` callers

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template: no gates. Working rules (010/011): smallest diff, reuse
existing patterns, one runnable check per non-trivial path. Pass before and after design.

## Project Structure

```text
web/app/globals.css            tokens (FR-1), .btn/.tile/.kb chunky shapes (FR-3), --font-display
web/app/layout.tsx             Lexend + Figtree + JetBrains Mono via next/font (FR-2)
web/scout/scout.css            vars alias globals; .ks buttons/tiles/tabs restyled
web/app/page.tsx  →  web/app/(app)/page.tsx   Home inside the shell (US1); drop its own DeepSpace
web/components/app/Shell.tsx   Sidebar + TabBar restyle, swords/video icons (FR-10)
web/components/Icon.tsx        + swords, video, crown, bolt, sprout, trophy if missing
web/components/ascii/Planet.tsx   ringed planet + satellite, ported from the boards (FR-8)
web/scout/EventApp.tsx         EventHeader (planet), EventTabs with key caps + 1–7 keys (FR-9)
web/scout/lib/sim.ts           + tierIcon(tier) next to tierOf (FR-5)
web/scout/lib/awards.ts        awardLook(type).color (FR-6)
web/scout/components/charts.tsx   epaColor → lavender scale; EpaNum dark text on chip (FR-4)
web/scout/views/*.tsx, web/components/app/{Recorder,JobView,Working}.tsx, web/app/(app)/{teams,space}/page.tsx   per-screen passes
web/scripts/shots.mjs          ROUTES = every in-scope route (SC-1)
web/tests/{tier,awards,epa}.test.ts   new/extended unit checks (SC-2)
```

## Design decisions

See `research.md` for the reasoning behind each. In short:

- **Primary gets its own pair.** New `--color-primary #C7B8FF` / `--color-on-primary #15112B`; primary buttons move to it.
  `--color-action` stays for links/focus so the ~35 old call sites don't flip to light-on-light all at once.
- **Aliases, not copies.** `scout.css` `--canvas: var(--color-canvas)` etc. (Tailwind `@theme static` emits them on `:root`).
- **Home moves into `(app)`** (public route already; Sidebar has a guest variant). Home's DeepSpace is dropped because
  SpaceBackdrop already draws the backdrop; AlienShip and search stay.
- **Planet reuses the ASCII machinery** in `components/ascii/` (its reduced-motion + offscreen pause), no new rAF loop.
- **Tab keys 1–7** via `useKeys`; off while focus is in an input and on the Scout tab (its forms own the keyboard).
- **Alliance award cards** show the real result (FTCScout awards, else the finals winner from playoff results already
  loaded); no prediction. The board's percentages for those two cards were illustrative.

## Delivery

One commit per story (US1 → US4) after `npm run typecheck && npm test` and a `shots.mjs` pass on that story's routes.
Stage only `web/` and `specs/012-ui-redesign/` (the tree has unrelated `kscout/` edits). No schema changes; **don't push
without asking** (any pushed branch deploys a Vercel preview against the prod Neon DB).
