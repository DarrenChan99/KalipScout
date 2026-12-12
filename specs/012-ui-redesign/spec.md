# Spec 012: Wire the new UI (Arcade shapes × Fieldside lavender) into the app

**Branch**: `012-ui-redesign` | **Date**: 2026-12-11 | **Status**: design agreed in chat across rounds 3–5 of the
style-directions canvas (https://claude.ai/artifact/TtYPfxP1mLgxgMCpmznE4b, boards G–W). Round 5 feedback applied:
better satellite, a color per award (alliances too), thinking orbs kept on Record, purple strength tiers with icons.

## Why

The app looks uniform, flat and "AI-made": one card style, small type, no hierarchy. The merged direction (chunky
Arcade shapes, Fieldside's lavender on a darker ground, ASCII only as small animated art) was approved board by
board. Goal of this pass: **after it, the new UI is what the app ships**, on every main screen, with no data or
behaviour regressions.

## Scope

In: every screen with a board: Home, Events, Scout launcher, Record (+ job view), Match scouting, Pit scouting,
Assignments, Team at event, Team history, Picklist, Awards, Data check, event Team tab (sync), Teams (vision stats),
Members, Rankings, Matches; the shared shell (sidebar, event header, event tabs, phone tab bar).

Out: legacy pages (`/vision`, `/m/…`, `/t/…`, `/calibrate…`) get the new tokens for free but no layout work; login/join/
privacy keep their layout (tokens only); no new data, no playoff/alliance simulation; no light theme (app is dark-only).

## User stories

- **US1 (P1) One shell everywhere.** Sidebar (Home, Events, Scout, Teams, Record, Team) on desktop, bottom tab bar on
  phone (Record as the round center button), event header with the animated ASCII planet + satellite, and event tabs
  Rankings · Matches · Awards · Scout · Picklist · Data check · Team with number keys 1–7. Home gets the shell too.
- **US2 (P1) Event data screens.** Rankings, Matches (hover cards with team names + EPA on win chances), Awards, Picklist,
  Data check, Team at event match their boards.
- **US3 (P1) Field screens.** Scout launcher, Match scouting (tablet), Pit scouting (phone), Assignments, event Team tab
  match their boards; big touch targets, existing QWERT/ASDFG/ZXCV keys unchanged.
- **US4 (P2) App screens.** Home, Events, Record + job view, Teams, Team history, Members match their boards.

## Requirements

- **FR-1 Tokens.** One palette: ground `#121214`, panels `#18181C`/`#1C1C20`, borders `#26262C`/`#34343B`, text
  `#F2F2F4`/`#A1A1AA`/`#8A8A93`, primary lavender `#C7B8FF` (text on it `#15112B`), deep `#8466FF`. Defined once
  (Tailwind `@theme` in `app/globals.css`); `scout/scout.css` vars alias them instead of restating hex.
- **FR-2 Type.** Lexend for headings, numbers and display (800 weight page titles), Figtree for body, JetBrains Mono for
  ASCII art only. No pixel fonts.
- **FR-3 Shapes.** Buttons and tiles are chunky: 2px borders, 12–22px radii, a 3–5px solid bottom shadow (`#0A0A0C`, or
  `#8E7CD9` under primary). Pressed = shadow collapses. Applies to both `.btn` (globals) and the `.ks` button rules.
- **FR-4 Color semantics (kept from memory).** Difficulty/schedule = green/orange/red. Win chance = red vs blue.
  Everything else is lavender. EPA chips: dark text on a lavender scale, lighter = higher EPA (round 4 fix 3).
- **FR-5 Strength tiers (Events, round 5).** Purple, with icons: Elite (top 5%) = crown on light lavender with a ring,
  Strong (top 25%) = bolt on mid purple, the rest = dot on gray. Developing keeps the sprout where a 4th tier shows.
  The orange/green tier colors are removed.
- **FR-6 Award colors (round 5).** Every award type has its own color, used for its icon tile, top stripe, bars, and
  "most likely" pills: Winning alliance gold `#FFC94D`, Finalist alliance silver `#D3DAE6`, Inspire `#F59BFF`, Think
  `#7CC8FF`, Connect `#FF8FC1`, Innovate `#5FE0CF`, Control `#A98BFF`, Motivate `#FFAD7A`, Design `#E4EE7A`; other
  awards fall back to their tone color. Alliance awards use a trophy icon. Winning/Finalist alliance cards show the
  real result once known: FTCScout's event awards, else the finals winner from the playoff results already loaded (no
  prediction; the board's percentages on those two cards were illustrative).
- **FR-7 Thinking orbs (round 5).** Record's upload list and every "Mac is working" state keep `thinking-orbs`
  (`PillOrb`, `WorkingPanel`), only restyled around them.
- **FR-8 ASCII art.** The ringed planet with the 2-row satellite (gold panels, white body, blinking antenna, hides behind
  the planet) sits in the event header; static frame under `prefers-reduced-motion`, paused offscreen.
- **FR-9 Key hints.** Small key-cap badges on event tabs (1–7), counters and table hints. None on the side nav.
  Tab number keys never fire while typing in an input or on the Scout form's letter keys.
- **FR-10 Icons.** Matches = crossed swords, Record = video camera, everywhere (sidebar, tabs, phone bar).
- **FR-11 No regressions.** Same routes, same data, same guest/role gating (guests see only Rankings/Matches/Awards),
  no horizontal scroll at 390 px, text contrast ≥ 4.5:1, touch targets ≥ 44 px on field screens.

## Success criteria

- **SC-1** Every in-scope route, at 1440×900 and 390×844, side by side with its board, shows the same structure and
  colors (checked by `scripts/shots.mjs` over all routes).
- **SC-2** `npm run typecheck` and `npm test` pass; new unit checks for tier icon mapping, award colors and EPA chip
  scale pass.
- **SC-3** No hard-coded old palette hex (`#6E50FF`, `#9D86FF`, `#1A1826`, `#14121D`, old tier greens) left in in-scope
  files.

## Assumptions

- Feedback in chat on boards counts as design approval; boards are the reference, this spec wins where they differ.
- Member avatar colors become lavender shades (green/orange stay reserved for difficulty).

## Status (implementation, 2026-12-11)

FR-1 to FR-11 are implemented on branch `012-ui-redesign`. SC-1: all 16 routes pass `scripts/shots.mjs` at desktop and
phone widths (no page overflow; every page has an h1). SC-3: none of the old palette hex values remain in `app`,
`components` or `scout`. Typecheck is clean and 66/66 tests pass. Not verified here: Teams and Members with real data,
because the dev server has no `DATABASE_URL`, and the signed-in role menu.
