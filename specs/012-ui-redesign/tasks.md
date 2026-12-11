# Tasks: 012 Wire the new UI into the app

**Input**: `specs/012-ui-redesign/` (spec.md, plan.md, research.md, data-model.md, contracts/ui.md, quickstart.md)
**Reference**: boards G–W in `.design-drafts/project/*.dc.html` (published canvas v16). Open the board for a screen
before restyling it; copy spacing, radii, sizes and colors from its inline styles.
**Tests**: requested by SC-2 (tier icons, award colors, EPA scale) plus `shots.mjs` coverage (SC-1). All paths are under `web/` unless noted.

## Phase 1: Setup

- [X] T001 Load Lexend (500–800), Figtree (400–700) and JetBrains Mono (400/700) with `next/font/google`, expose `--font-display`/`--font-sans`/`--font-mono`, remove Geist, in `app/layout.tsx` (research R3, data-model.md "Font tokens")
- [X] T002 [P] Extend `ROUTES` in `scripts/shots.mjs` to every in-scope route: `/`, `/events`, sample event (`SAMPLE_CODE` from `scout/lib/sample.ts`) × rankings/matches/awards/scout/picklist/data/sync + `team/<n>` + `match/Q1`, `/scout`, `/teams`, `/teams/23346`, `/record`, `/space`; default base `http://localhost:3100` (research R10)
- [X] T003 [P] Take "before" shots: `GOOGLE_CLIENT_ID= npm run dev`, `node scripts/shots.mjs`, keep `docs/ui/` output as the baseline (quickstart.md). *Done as: the committed `docs/ui` PNGs are the baseline; working shots go to `SHOTS_OUT`.*

## Phase 2: Foundational (blocks every story)

- [X] T004 Replace palette values in `app/globals.css` `@theme static` per spec FR-1, add `--color-primary #C7B8FF`, `--color-on-primary #15112B`, `--color-primary-deep #8466FF`, `--radius-tile`, `--radius-control`, `--shadow-chunk`, `--shadow-chunk-primary` (data-model.md "Palette tokens", "Shape tokens"; research R1)
- [X] T005 Restyle shared classes in `app/globals.css`: `.btn`/`.btn-secondary` (2px border, 12px radius, chunk shadow, pressed collapse), `.btn-primary` on primary/on-primary, `.card` → tile, new `.kb` key cap, `.label` caps, `.display`/`h1` in `--font-display` 800 (spec FR-2, FR-3)
- [X] T006 Turn `scout/scout.css` palette + alias vars (`--canvas … --accent --green --lose`, `--sans`, `--mono`) into `var(--color-…)`/`var(--font-…)` aliases; restyle `.ks` button, tile, segmented, tab and table-row rules to match T005 (research R1)
- [X] T007 Grep `bg-action|btn-primary|var(--action)|--action\b` across `app components scout` (~35 sites); move primary fills to `--color-primary` and fix each site's text color to on-primary; leave links/focus on `action` (research R2)
- [X] T008 Remove hard-coded old hex (`#6E50FF #9D86FF #1A1826 #14121D` and old tier greens) from `components/app/Shell.tsx`, `app/globals.css`, `scout/scout.css` (spec SC-3)
- [X] T009 [P] Add icons `swords`, `video`, `crown`, `bolt`, `sprout`, `trophy` to `components/Icon.tsx` if missing (paths: crown/bolt/sprout from commit b4b2689, trophy from `.design-drafts/project/Awards.dc.html`) (spec FR-10)
- [X] T010 [P] Test first: `tests/epa.test.ts` asserts `epaColor` is a lavender ramp, monotonically lighter with pct, every value ≥ 4.5:1 against `#15112B` (data-model.md "EPA scale")
- [X] T011 Rewrite `epaColor` (moved to `scout/lib/sim.ts`, re-exported from charts) to the board ramp (`#927EEC` → `#E6E0FF`; `#5A4BA8` failed 4.5:1) and make `EpaNum` a chip (bg = epaColor, text `#15112B`) in `scout/components/charts.tsx`; update the 4 callers that used it as text color (`EventList.tsx`, `TeamHistory.tsx`, `MatchPage.tsx`, `Preview.tsx`) (spec FR-4, research R9)

**Checkpoint**: `npm run typecheck && npm test`; every page now has the new palette, fonts and buttons.

## Phase 3: US1 One shell everywhere (P1) 🎯 MVP

**Goal**: sidebar / phone tab bar / event header + tabs match boards G, H, I. **Independent test**: shots of `/`, `/events`, sample-event rankings at both sizes match boards; keys 1–7 switch tabs.

- [X] T012 [US1] Restyle `Sidebar` and `TabBar` in `components/app/Shell.tsx` from the board's sidebar/tabbar (`.design-drafts/project/Home.dc.html`): wordmark, nav rows with icons, active row raised, "Your team" card at bottom, no key badges; phone bar with round Record (video icon) center button
- [X] T013 [US1] Move `app/page.tsx` → `app/(app)/page.tsx` (git mv), delete its `DeepSpace` (SpaceBackdrop covers it), keep AlienShip + search; check guest view still renders signed-out (research R4)
- [X] T014 [P] [US1] Create `components/ascii/Planet.tsx`: port `planet(t)` from `.design-drafts/project/Rankings.dc.html` (5 `<pre>` layers: 3 planet shades, satellite body `#FFFFFF`, panels `#FFD36B`), drive it with the existing ASCII animation helper in `components/ascii/` (static under reduced motion, paused offscreen) (spec FR-8, research R5)
- [X] T015 [US1] Restyle `EventHeader` in `scout/EventApp.tsx`: status pill, meta line, 800 Lexend title, played/teams/updated line, Refresh with `R` key cap, `<Planet>` on the right (hidden < 900px) (board G)
- [X] T016 [US1] Restyle `EventTabs` in `scout/EventApp.tsx` as chunky tab buttons with icons and `.kb` caps 1–7 (Matches = swords); bind 1–7 with `useKeys` from `scout/lib/keys.ts` to visible tabs in order, skipped in inputs and on the Scout tab (spec FR-9, research R6, data-model.md "Event tab")
- [X] T017 [US1] Run shots for `/`, `/events`, sample rankings; fix horizontal scroll and contrast; commit US1 (stage `web/` + `specs/012-ui-redesign/` only)

## Phase 4: US2 Event data screens (P1)

**Goal**: Rankings, Matches, Awards, Picklist, Data check, Team at event match boards G, H, S, R, T, P. **Independent test**: sample-event shots of those tabs match boards; hover a win chance shows team names + EPA.

- [X] T018 [P] [US2] Test first: `tests/tier.test.ts` asserts `tierIcon` returns crown/bolt/dot/sprout for Elite/Strong/Average/Developing and `tierOf` cutoffs unchanged (data-model.md "Tier look")
- [X] T019 [P] [US2] Test first: extend `tests/awards.test.ts`: `awardLook(t).color` matches spec FR-6 for the 9 named types, falls back by tone, `Winner`/`Finalist` use trophy (data-model.md "Award look")
- [X] T020 [US2] Add `tierIcon(tier)` + tier look (fg/bg/ring per research R7) to `scout/lib/sim.ts`
- [X] T021 [US2] Add `color` to `awardLook` in `scout/lib/awards.ts` (spec FR-6, research R8)
- [ ] T022 [P] [US2] Rankings: top-EPA tile (lavender, big number), Predictions/Matches tiles, table with joined Auto/Tele/End bar, swing, form bars, schedule pill (difficulty colors), Summary/Details + From matches/scouting segments, in `scout/views/Rankings.tsx` (board G)
- [ ] T023 [P] [US2] Matches: match rows, red/blue team chips with team-name + EPA tooltip, win-chance bar red vs blue with hover popover, in `MatchesTab` (`scout/EventApp.tsx`), `scout/views/MatchTable.tsx`, `scout/views/MatchPage.tsx` (board H; spec FR-4 color rules)
- [ ] T024 [P] [US2] Awards: per-award colored cards in a 3-col grid (icon tile, top stripe, bars at 100/60/35% opacity, colored WINNER/MARKED pill), "most likely" pills in award colors, Winning/Finalist alliance cards from real results (FTCScout awards, else finals winner from loaded playoff results), in `scout/views/Awards.tsx` (board S, spec FR-6)
- [ ] T025 [P] [US2] Picklist in `scout/views/Picklist.tsx` (board R)
- [ ] T026 [P] [US2] Data check in `scout/views/DataCheck.tsx`; orange only for flagged gaps (board T)
- [ ] T027 [P] [US2] Team at event in `scout/views/TeamPage.tsx` (board P)
- [ ] T028 [US2] Shots for the 6 tabs, fix, commit US2

## Phase 5: US3 Field screens (P1)

**Goal**: Scout launcher, Match scouting (tablet), Pit scouting (phone), Assignments, event Team tab match boards K, M, N, O, U. **Independent test**: shots at 834 and 390 px match boards; QWERT/ASDFG/ZXCV still count; every control ≥ 44px.

- [ ] T029 [P] [US3] Scout launcher in `scout/views/ScoutStart.tsx` (board K)
- [ ] T030 [US3] Match scouting `MatchForm` + Match/Pit/Assignments segmented control in `scout/views/Scout.tsx`: big counters with letter key caps, phase sections, submit `⌘↵` (board M)
- [ ] T031 [US3] Pit scouting `PitForm` in `scout/views/Scout.tsx`, phone layout (board N)
- [ ] T032 [P] [US3] Assignments in `scout/views/Assign.tsx` (board O)
- [ ] T033 [US3] Event Team tab: `Sync` in `scout/views/Scout.tsx` + `scout/views/Team.tsx` (board U)
- [ ] T034 [US3] Shots at tablet/phone widths, check keys and 44px targets, commit US3

## Phase 6: US4 App screens (P2)

**Goal**: Home, Events, Record + job view, Teams, Team history, Members match boards I, J, L, V, Q, W. **Independent test**: shots match boards; Record pills show orbs while uploading/processing.

- [ ] T035 [US4] Home content in `app/(app)/page.tsx` (board I)
- [ ] T036 [US4] Events in `scout/Home.tsx` + `scout/views/EventList.tsx`: recents strip, code/search panel, filter chips, week stepper, event rows; strength chips use `tierIcon` + tier look (crown/bolt/dot, purple), footnote with icons (board J, spec FR-5)
- [ ] T037 [US4] Record in `components/app/Recorder.tsx` and `app/(app)/record/page.tsx`: camera frame with corner circles, Record/Choose/YouTube row, Mark matches table (red/blue inputs), event tile, Recent uploads with `PillOrb` on Uploading/Processing/Downloading, `WorkingPanel` restyled as a tile around the existing orb (board L, spec FR-7)
- [ ] T038 [US4] Job view in `components/app/JobView.tsx` + `components/app/Working.tsx`: keep `ThinkingOrb`, restyle card/progress to tokens (spec FR-7)
- [ ] T039 [P] [US4] Teams vision stats in `app/(app)/teams/page.tsx` (board V)
- [ ] T040 [P] [US4] Team history in `scout/views/TeamHistory.tsx`; award list uses `awardLook().color` (board Q, spec FR-6)
- [ ] T041 [P] [US4] Members in `app/(app)/space/page.tsx`: one "Change role ▾" button per row, lavender avatar shades (board W, spec Assumptions)
- [ ] T042 [US4] Shots for these routes, fix, commit US4

## Phase 7: Polish

- [ ] T043 Run quickstart.md end to end (typecheck, tests, all shots, SC-3 grep, manual keys + reduced motion)
- [ ] T044 [P] Delete dead CSS left in `scout/scout.css` and `app/globals.css` (old tier/action rules, unused aliases)
- [ ] T045 [P] Update `docs/ui/README.md` with the new screenshot list
- [ ] T046 Tick FRs in `specs/012-ui-redesign/spec.md`; ask before pushing (Vercel preview uses the prod Neon DB)

## Dependencies

- Setup (T001–T003) → Foundational (T004–T011) → stories.
- US1 first (the shell frames every other shot). US2, US3, US4 are independent of each other after US1; T036 needs T020, T040 needs T021.
- Within a story: tests → helpers → screens → shots/commit.

## Parallel examples

- Foundational: T009 ∥ T010 (different files) while T004–T008 run in order (same CSS files).
- US2: T018 ∥ T019, then T022 ∥ T023 ∥ T024 ∥ T025 ∥ T026 ∥ T027 (one view file each).
- US3: T029 ∥ T032; T030 → T031 → T033 share `Scout.tsx`, so they run in order.
- US4: T039 ∥ T040 ∥ T041.

## Implementation strategy

MVP = Phases 1–3: new palette, fonts, buttons and shell across the whole app (every screen already looks like it
belongs). Then US2 → US3 → US4, one commit each, shots checked against boards before each commit.
