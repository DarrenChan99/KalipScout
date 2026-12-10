---
description: "Task list for merging Kyvan's NorCal + projection work onto the FIRST-API app"
---

# Tasks: Merge Kyvan's NorCal + projection work onto the FIRST-API app

**Input**: `specs/003-scout-merge/` (spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: One unit test is required by spec.md success criteria (`web/tests/strength.test.ts`).

**Organization**: spec.md lists requirements, not user stories, so the requirements are grouped into three stories:

- **US1 (P1)**: NorCal events show norcalftc.org registrations until FIRST posts a team list (FR7, FR8).
- **US2 (P1)**: Team strength (real or projected from the two prior seasons) comes from FIRST, not FTCScout (FR1–FR6, FR8).
- **US3 (P2)**: Kyvan's ranking columns, schedule strength, and preview UI render with FIRST wording (FR7 copy).

All paths are relative to the repo root. The app lives in `web/`.

## Phase 1: Setup

- [X] T001 Confirm the working tree is clean on `003-scout-merge` and `git fetch origin`. Record that `origin/add-scout-app` is still at `db0022a`; if it has moved, rerun `git merge-tree --write-tree --name-only HEAD origin/add-scout-app` and update the conflict list in plan.md

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: Kyvan's commits are merged and the tree compiles, with no FTCScout calls.

- [X] T002 Run `git merge --no-ff --no-commit origin/add-scout-app` on `003-scout-merge`. Expect conflicts only in `web/scout/lib/events.ts`, `web/scout/views/EventList.tsx`, `web/scout/views/Preview.tsx`
- [X] T003 Resolve `web/scout/lib/events.ts`: keep main's FIRST `fetchList`/`load`/`seasonStats`/`getJSON` import and `first:qs:` cache key. Add Kyvan's `TeamStat` (data-model.md `TeamStat.rank`, `TeamStat.proj`, `TeamStat.parts`), `ListEvent.norcal`, `strengthLine`, `probit`, `ncdf`, `pctOf`, and `toStats(raw, season, active)` unchanged. Delete `loadSpread`, `readSpread`, `spreadKey`, `SPREAD_AT`, the `gql` import, `loadStatsNow`, and the FTCScout `queue` (research.md R4). Leave `loadStats` calling main's loader for now (rewired in T008)
- [X] T004 [P] Resolve `web/scout/views/EventList.tsx`: take Kyvan's NorCal merge (`cachedNorcal`/`loadNorcal`/`matchNorcal`), external-event rows, `tchip proj` chips, and `strengthLine` tooltips. Keep main's `loadStats(season, nums, active, onBatch)` call signature and FIRST data path
- [X] T005 [P] Resolve `web/scout/views/Preview.tsx`: take Kyvan's `useSeasonStrength`, strength-sorted "Teams going" table, `proj.` tag, and schedule-strength pills. Keep main's `activeTeams`/`loadStats` imports from `../lib/events`
- [X] T006 Confirm `git grep -n "gql\|ftcscout.org\|api/ftcscout" -- web/scout web/lib web/app` returns nothing, then run `cd web && npx tsc --noEmit` until clean

**Checkpoint**: the merge compiles and the app loads; strength may show only teams with real results until US2.

---

## Phase 3: User Story 2: strength from FIRST, three seasons (P1, MVP)

**Goal**: every team at an event has a strength: real 2026 OPR, or a projection from 2025/2024 FIRST ranks.

**Independent test**: `npm test` passes `strength.test.ts`. The preview of an upcoming event shows `proj.` values whose tooltips cite 2025/2024 ranks.

- [X] T007 [P] [US2] Write `web/tests/strength.test.ts` (node:test + assert) against an exported pure `buildRaw(cur, prev1, prev2)` plus `toStats`. Cover three teams: one with 2026 results (keeps its OPR/rank; `parts.tele`/`parts.eg` = rest × 0.75/0.25 per data-model.md `RawStat.dc`, `RawStat.eg`), one with only 2025/2024 ranks (gets `proj` and `rank: null` per data-model.md `TeamStat.proj`, `TeamStat.rank`), and one in no season (pct 0.35, per data-model.md `RawStat.rookieYear` = null). Must fail before T008
- [X] T008 [US2] In `web/scout/lib/events.ts`, add exported `buildRaw(cur, prev1, prev2)` producing data-model.md `RawStat` (`RawStat.tot`, `RawStat.rank`, `RawStat.ranked`, `RawStat.auto`, `RawStat.dc`, `RawStat.eg`, `RawStat.rank-1`, `RawStat.ranked-1`, `RawStat.rank-2`, `RawStat.ranked-2`, `RawStat.rookieYear`) from three data-model.md `SeasonStats` values. Include every team in `nums` that is absent from `cur` with null `tot`/`rank`
- [X] T009 [US2] In `web/scout/lib/events.ts`, change the client cache and `loadStats`: fetch `kind=stats` for `season`, `season-1`, `season-2` in parallel per contracts/api-first-stats.md. Cache the current season's full 4-column map, and only `{active, rank}` for past seasons, under `first:qs2:<season>` (research.md R5). A rejected past season becomes an empty map (FR8). Then `onBatch(toStats(buildRaw(...), season, active))`. Make `cachedStats` use the same path
- [X] T010 [US2] In `web/app/api/first/route.ts`, change `kind=stats` to return the full data-model.md `SeasonStats.s` tuple `[opr, rank, auto, rest]` instead of `[v[0], v[1]]` (contracts/api-first-stats.md)
- [X] T011 [US2] In `web/lib/live.ts`, give `stats(season)` a days-long `cacheLife` when `season < SEASON` (keep "hours" for the current season). Use two cached functions if one `"use cache"` body can't branch on `cacheLife`
- [X] T012 [US2] In `web/scout/EventApp.tsx`, make sure Kyvan's starting-EPA prior (`computeModel(ev, prior)`) reads `TeamStat.parts` (data-model.md `TeamStat.parts`) from the new loader. Run `cd web && npm test` and confirm T007 now passes

**Checkpoint**: US2 works on its own: strength and projections come from FIRST only.

---

## Phase 4: User Story 1: NorCal registrations (P1)

**Goal**: NorCal events with an empty FIRST team list show norcalftc.org registrations, labeled with their source. FIRST wins once it posts a list.

**Independent test**: `curl /api/norcal` returns about 20 events. The Events page for "California: NorCal" shows "registered on NorCal FTC" chips on upcoming qualifiers.

- [X] T013 [P] [US1] Verify `web/lib/norcal.ts` and `web/app/api/norcal/route.ts` arrived unchanged from `origin/add-scout-app` (`git diff origin/add-scout-app -- <files>` is empty), with data-model.md `NorcalEvent.teams` filled by the scraper
- [X] T014 [US1] In `web/scout/lib/norcal.ts`, `web/scout/EventApp.tsx`, `web/scout/views/EventList.tsx`, change user-facing copy and comments "FTCScout hasn't posted…" / "Not on FTCScout yet" to FIRST wording. Keep the precedence rule (norcalftc.org only while the FIRST list is empty; spec.md Decision 2)
- [X] T015 [US1] Confirm `matchNorcal`/`norcalFor` match against main's FIRST `ListEvent.type` values (the same `TYPES` strings as `regionEvents` in `web/lib/first.ts`, e.g. `'Qualifier'`). If FIRST's type labels differ from FTCScout's, map them in `web/scout/lib/norcal.ts`

**Checkpoint**: US1 works on its own on top of Phase 2.

---

## Phase 5: User Story 3: Kyvan's UI on FIRST (P2)

**Goal**: the ranking columns, schedule strength, and preview text read correctly against FIRST data.

**Independent test**: Rankings "details" view and the Preview footnote render with no "FTCScout" text and no console errors.

- [X] T016 [P] [US3] In `web/scout/views/Preview.tsx` and `web/scout/views/EventList.tsx`, rewrite the explanatory footnotes: "season-wide OPR from FIRST event results", drop the rookie sentence (research.md R3), and keep the tier thresholds
- [X] T017 [P] [US3] In `web/scout/views/Rankings.tsx`, check the merged columns read fields present in main's FIRST-shaped `RawEvent` (`web/lib/first.ts` `toEvent`). Fix any that only FTCScout supplied

---

## Phase 6: Polish and verification

- [X] T018 Run `cd web && npm test && npx tsc --noEmit && npx next build`. All must pass
- [X] T019 Run quickstart.md checks against `npx next start -p 3123` (stats tuple has 4 numbers; `/api/norcal` events; NorCal Events page; preview projections; no console errors)
- [X] T020 Run `grep -rn "FTCScout" web/scout web/app`. Only historical code comments may remain, no UI strings
- [X] T021 Commit the merge on `003-scout-merge` (message names Kyvan's 4 commits and the FIRST rewiring), then **ask the user** before `git push` and fast-forwarding `main`

---

## Dependencies and execution order

- Setup (T001) → Foundational (T002–T006) → US2, US1, US3 (each needs only Phase 2) → Polish
- Within US2: T007 before T008; T008 → T009 → T012; T010 and T011 are independent of T008/T009 (server side)
- US1 and US3 don't depend on US2. Their checks only look better once US2 projections exist

## Parallel opportunities

- T004 ∥ T005 (different view files, after T003 is staged)
- US2: T007 ∥ T010 ∥ T011
- US1 T013 ∥ US3 T016/T017 (different files)

## Implementation strategy

MVP = Phase 2 + US2. That lands Kyvan's merge with FIRST-only strength, which is the riskiest part.
Then US1 (mostly verification plus copy), US3 (copy and column checks), and Phase 6. Push only after the user says yes (T021).

## Implementation notes (2026-12-09)

- `buildRaw` and Kyvan's `toStats`/`strengthLine` live in `web/scout/lib/strength.ts`, not `events.ts`. Node's test runner
  needs `.ts`-extension imports and `events.ts` imports `./api`. `events.ts` re-exports `TeamStat`/`strengthLine`, so view imports are unchanged.
- Smoke results: 18 NorCal events show norcalftc.org teams; the USCANOSJQ3 preview shows 16 projected teams (none have 2026 results yet); 0 console errors.
  Cold stats: 2026 5.2s, 2025 11.7s, 2024 9.5s.
