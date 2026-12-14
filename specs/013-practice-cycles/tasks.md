# Tasks: Practice scouting with volleys, cycles and tips

**Input**: [spec.md](spec.md), [plan.md](plan.md), [data-model.md](data-model.md), [contracts/](contracts/), [research.md](research.md)
**Tests**: SC-2 asks for unit tests of the derive rules → `web/tests/practice.test.ts` before the module.

## Phase 1: Setup

- [X] T001 Copy the team's match track to `web/public/sounds/match.mp3` (research.md "Clock and audio")
- [X] T002 [P] Create the scoped stylesheet `web/practice/practice.css` (tokens from `web/app/globals.css`, look from `.design-drafts/practice/practice-drafts.html`)

## Phase 2: Foundational (blocks every story)

- [X] T003 Write failing tests in `web/tests/practice.test.ts`: volley grouping (FR-2), tips/undo/merge (FR-3), stats gaps and spread (FR-4), streak, timing per type (data-model.md "Timing per match type"), drivers list (FR-9)
- [X] T004 Implement `web/scout/lib/practice.ts` (no imports): types, `TIMING`, `derive()`, `stats()`, `streak()`, `drivers()`, `fmt()`; Volley/Tip/Stats per data-model.md "Derived"; make T003 pass
- [X] T005 Add `PracticeEntry` to `Entry` in `web/scout/lib/store.ts` with every field of data-model.md `PracticeEntry` (`PracticeEntry.kind`, `PracticeEntry.event`, `PracticeEntry.taps` …); `isEntry` accepts `kind === 'practice'` with array `taps`
- [X] T006 Skip non-match entries in `summarize()` in `web/scout/lib/store.ts` and fix every `npm run typecheck` error from the widened union so no event view or team stat sees practice entries (FR-8)
- [X] T007 [P] Create `web/practice/useTeamSync.ts`: load the team, call `resumeSync()` when signed in (as `web/scout/views/ScoutStart.tsx` does), return roster + me
- [X] T008 [P] Create `web/practice/audio.ts`: one shared `<audio>` for `/sounds/match.mp3`, `seekPlay(matchT)`, `pause()`, `stopAfter(ms)`, mute flag, `wakeLock(on)` (FR-6, research.md "Keeping the phone awake")

## Phase 3: US1 Tap a live run (P1) 🎯 MVP

**Independent test**: quickstart scenarios 1–3 on a phone and a laptop.

- [X] T009 [US1] Build the start screen in `web/practice/Live.tsx`: run name, match type segmented (Full/Auto/Teleop/Free with lengths), Practice/Scrim, battery input (data-model.md `PracticeEntry.volt`), driver chips + "+ Add driver" (`PracticeEntry.driver`, FR-9), Start
- [X] T010 [US1] Clock + countdown in `web/practice/Live.tsx`: timestamp clock, phase label (AUTO/TRANSITION/TELEOP/FLOWERS OPEN/ENDGAME), full-screen 3·2·1, taps ignored during countdown, auto-stop at the type's end, audio via `audio.ts` (FR-5, FR-6)
- [X] T011 [US1] Pad in `web/practice/Live.tsx`: volley card (balls + made/shot), MADE over MISSED, hive bar with count to next tip + TIP, auto-tip toast with Undo tip, recent volley chips, Undo; laptop layout adds live shot timeline + volley table + key legend; keyboard per contracts/ui.md
- [X] T012 [US1] Save on Stop in `web/practice/Live.tsx`: `upsert()` a PracticeEntry (data-model.md `PracticeEntry.taps`, `PracticeEntry.dur`, `PracticeEntry.started`), saved screen with KPIs and "See breakdown"
- [X] T013 [US1] Route `web/app/(app)/space/practice/new/page.tsx` loading `Live` client-only

## Phase 4: US2 See the run (P1)

**Independent test**: quickstart scenario 5.

- [X] T014 [P] [US2] `ShotTimeline` (balls at true time, tip bands + cycle seconds, long gaps, phase shading, ticks as match clock, optional playhead) and `PaceChart` in `web/practice/Charts.tsx`
- [X] T015 [US2] `web/practice/RunPage.tsx`: finding sentence, settings line, KPIs with ▲▼ vs median of the previous five runs, timeline, Compare tab with `PaceChart`, rename and delete (FR-10)
- [X] T016 [US2] Route `web/app/(app)/space/practice/[id]/page.tsx`; unknown id → not-found card

## Phase 5: US3 Compare runs (P2)

**Independent test**: quickstart scenario 6 and the list at 390 px.

- [X] T017 [P] [US3] `ShotStrip` in `web/practice/Charts.tsx`
- [X] T018 [US3] `web/practice/List.tsx`: header finding, filters (driver, session), report table (strip, tips, gap range, made/volley, accuracy, best in green), phone cards, empty state, New run
- [X] T019 [US3] Route `web/app/(app)/space/practice/page.tsx`; Practice card on `web/app/(app)/space/page.tsx`; Practice shortcut on `web/scout/views/ScoutStart.tsx`

## Phase 6: US4 Run menu (P2)

- [X] T020 [US4] ⋯ menu in `web/practice/Live.tsx` (sheet on phone, dropdown on laptop): rename, undo, sounds, session, driver, battery, discard with in-menu confirm (FR-10)

## Phase 7: US5 Delight (P3)

- [X] T021 [P] [US5] ASCII hive + bee piece `web/components/ascii/hive.ts` and a `Hive` canvas component in `web/practice/Live.tsx` (FR-11)
- [X] T022 [US5] Effects in `web/practice/Live.tsx` + `web/practice/practice.css`: ball flight, miss shake, tip flash + ASCII sparks, streak chip, countdown ring, last-10-s pulse, Start→MADE view transition, `Scramble` on "Run saved", haptic tick; all off under reduced motion

## Phase 8: Polish

- [X] T023 Run `npm test`, `npm run typecheck`; drive quickstart scenarios 1–5 in a browser at 390 px and 1360 px; fix what breaks
- [X] T024 Update `README.md` (Practice in the feature list) and tick tasks

## Dependencies

Setup → Foundational (T003→T004; T005→T006) → US1 → US2 (needs saved runs) → US3 → US4 (same file as US1) → US5 → Polish.
US2 and US3 charts (T014, T017) can be built in parallel with US1 once T004 exists.

## Parallel example

T002, T007, T008 together after T001; T014 and T017 while T009–T012 are in progress.

## Implementation strategy

MVP = Phases 1–3 (tap and save a run). Then US2 (see it), US3 (compare), US4, US5, polish. One commit per phase.
