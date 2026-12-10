# Tasks: JSR and live award what-if (009)

**Input**: `plan.md`, `spec.md`, `data-model.md`, `contracts/award-model.md`, `research.md`, `quickstart.md`.
User stories: **US1** JSR, uncertainty and the whole-event model (P1). **US2** contention and the deeper dive (P2).
**US3** live what-if (P3). Tests are requested by spec SC-4/SC-5.

## Phase 1: Setup

- [X] T001 Branch `009-award-joint-model` exists with the spec docs committed (done in planning)

## Phase 2: Foundational (the fit)

- [X] T002 In `web/scripts/awards_fit.py`, make `build()` return fit rows (award fields exclude earlier-drawn winners in `AWARDS` order) and full rows (everyone), each with per-team decayed `seen`. Fit on fit rows; backtest, `table`, AUC, calibration and parity on full rows (data-model.md `AwardModel.weights`, `AwardModel.backtest`)
- [X] T003 In `web/scripts/awards_fit.py`, add σ to the backtest simulation (one N(0, σ(t)²) draw per team per run, σ(t) = σ₀/√(1+seen)), choose σ₀ from {0, .25, .5, .75, 1, 1.5} by backtest log loss, print the contender check, write `sigma0` and parity `jsr` (data-model.md `AwardModel.sigma0`; contracts/award-model.md §1–2)

## Phase 3: US1, JSR and the whole-event model (P1)

**Independent test**: `npm test` parity passes for odds and JSR; each team's chances sum to its any-award chance.

- [X] T004 [US1] Tests in `web/tests/awards.test.ts`: JSR is 0 for a returning team with no awards; JSR parity with the fixture; `sd` shrinks with events seen; an old JSON without `sigma0` still predicts
- [X] T005 [US1] In `web/scout/lib/awardModel.ts`, add `sigma0` to `AwardModel`; add `jsr`, `sd` and `lean` to `TeamChance`; draw ε per team per run by Box–Muller on the seeded RNG (data-model.md `TeamChance.jsr`, `TeamChance.sd`, `TeamChance.lean`)

## Phase 4: US2, contention and the deeper dive (P2)

**Independent test**: award cards list contenders by the 80%/5/5% rule; opening a team shows every award's chance and JSR.

- [X] T006 [US2] In `web/scout/lib/awardModel.ts`, `awards[i].top` becomes the contention list (data-model.md `Prediction.awards`), with a test in `web/tests/awards.test.ts`
- [X] T007 [US2] In `web/scout/views/Awards.tsx`, add a JSR ± column to the row; the deeper dive shows JSR's meaning, every award's chance and past awards; `AwardLine` adds JSR; styles in `web/scout/scout.css`

## Phase 5: US3, live what-if (P3)

**Independent test**: right-click or long-press a row and choose "Won Think"; the bar appears and the numbers update; Reset restores them.

- [X] T008 [US3] Tests in `web/tests/awards.test.ts`: what-if matches exact enumeration on a small event (σ₀ 0); `{}` equals no marks; an impossible mark gives `impossible`; a marked team has `by` = 1
- [X] T009 [US3] In `web/scout/lib/awardModel.ts`, `predict(…, fixed)` by sequential importance sampling; seed includes the marks (data-model.md `Prediction.fixed`, `Prediction.impossible`, `Fixed`)
- [X] T010 [US3] In `web/scout/views/Awards.tsx`, add the what-if menu (long-press 500 ms, right-click, ⋯ button on hover/focus, "What if…" in the deeper dive), the marks state with the data-model.md `Fixed` rules, and the "What-if: N awards marked · Reset" bar; styles in `web/scout/scout.css`

## Phase 6: Polish

- [X] T011 Run `uv run --no-project web/scripts/awards_fit.py 2026` to regenerate `web/scout/lib/awardHistory.json` and `web/tests/fixtures/awards-parity.json`; selfcheck passes
- [X] T012 `npm test`, `npm run typecheck`, `npx next build` in `web/`; browser check at 390px and on desktop per quickstart.md step 4
- [X] T013 Update the method text in `specs/008-award-predictor/spec.md` "How it works" to point at 009, and `DESIGN.md` if it lists the Awards tab

## Dependencies

T002 → T003 → T011 (the data file) ; T004–T005 → T006 → T008–T009 (all in `awardModel.ts`, sequential) ; T007 and T010
need T005 and T009. Parallel: T002/T003 (Python) can run alongside T004–T006 (TypeScript); parity tests pass only
after T011.

## Strategy

MVP is US1: the refit model and JSR on the existing tab. US2 and US3 layer on without changing the model again.
