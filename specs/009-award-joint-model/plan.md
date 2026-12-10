# Implementation Plan: JSR and live award what-if

**Branch**: `009-award-joint-model` | **Date**: 2026-12-10 | **Spec**: `specs/009-award-joint-model/spec.md`

**Input**: Feature specification from `/specs/009-award-joint-model/spec.md`

## Summary

Refit spec 008's award model as a sequential logit (each award fitted only against teams not picked by an earlier
award, so the fit matches the draw). Add a per-team uncertainty that the simulation draws once per run. Report each
team's JSR (its average score across awards). Let viewers mark announced awards and re-simulate by importance
sampling. Same data file, same tab, no new dependencies.

## Technical Context

**Language/Version**: TypeScript 5 (Next 16, React 19); Python 3.12 for the fit script

**Primary Dependencies**: none new. numpy and scipy in the script only, through `uv run`

**Storage**: `web/scout/lib/awardHistory.json` (generated, committed); marks live in React state only

**Testing**: `node --test tests/*.test.ts` from `web/`; the script's `selfcheck()`; headless Chrome at 390px

**Target Platform**: browser (phone and desktop), Vercel

**Project Type**: web app (existing `web/`)

**Performance Goals**: `predict` with 2,000 runs and 9 awards for 40 teams in under 100 ms, so a mark re-renders at once

**Constraints**: no peeking (008 FR-1); no `personName`; `awardModel.ts` has no `@/` imports (it runs under `node --test`)

**Scale/Scope**: about 100 events of history; events of 10–40 teams

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template, so there are no gates. The project's working rules apply
instead: the smallest diff, reuse 008's code, one runnable check per non-trivial path. Pass, before and after
design.

## Project Structure

### Documentation (this feature)

```text
specs/009-award-joint-model/
├── spec.md
├── plan.md            # this file
├── research.md        # Phase 0 (model comparison, σ₀, decisions)
├── experiment.py      # throwaway backtest behind research.md
├── data-model.md      # Phase 1
├── quickstart.md      # Phase 1
├── contracts/
│   └── award-model.md # JSON file shape and the predict() interface
└── tasks.md           # /speckit-tasks
```

### Source Code

```text
web/
├── scripts/awards_fit.py          # conditional fit rows + full rows, σ₀ grid, contender check, new JSON fields
├── scout/lib/awardModel.ts        # σ draw, importance-sampled what-if, JSR/lean/sd in the output
├── scout/lib/awardHistory.json    # regenerated (adds sigma0, backtest.logloss, contender)
├── scout/views/Awards.tsx         # JSR column, deeper dive, contention lists, what-if menu and bar
├── scout/views/TeamHistory.tsx    # untouched; AwardLine (in Awards.tsx) adds JSR
├── scout/scout.css                # menu, ⋯ button, what-if bar
└── tests/awards.test.ts, tests/fixtures/awards-parity.json
```

**Structure Decision**: Change 008's files in place. No new modules. The what-if menu is a small component inside
`Awards.tsx`, since nothing else uses it.

## Design notes

- **Fit rows vs scoring rows.** `build()` returns both. In `fit` rows, award *a*'s field drops the teams who won
  an award earlier in `AWARDS` order at that event. `full` rows keep everyone; the backtest, `table`, AUC,
  calibration, σ₀ choice and parity fixture use them.
- **σ in the simulation.** σ(t) = σ₀/√(1 + seen(t)), where seen is the decayed events-attended total `record()`
  already keeps. Each run draws ε(t) ~ N(0, σ(t)²) (Box–Muller on the existing seeded mulberry32) and multiplies team
  *t*'s odds for every award by e^ε. The Python backtest does the same.
- **What-if.** `predict(model, history, target, fixed?)`, where `fixed` maps award → team. Per run, in draw order:
  - **Fixed award:** if its team is taken, the run's weight goes to 0. Otherwise weight ×= p(team)/Σp(eligible), and
    take it.
  - **Free award:** let `m` be the eligible odds of teams fixed to other, later awards. Weight ×= 1 − m/Σp(eligible),
    and draw from the rest.
  - Chances are Σweight·[won] / Σweight. If every run has weight 0 (an impossible mark), return `impossible: true`.
    The UI also prevents such marks in advance.
- **JSR.** JSR(t) = mean over the awards given of z(t,a), where z is the same score `oddsFrom` exponentiates (before
  the Inspire bar). lean(t,a) = z − JSR. sd(t) = σ(t). These are new fields on `TeamChance`.
- **Posted awards** from FTCScout are shown as winners beside the prediction, not passed as `fixed` (spec FR-12); only the viewer's marks are.
- **Gestures.**
  - **Long-press:** `onPointerDown` starts a 500 ms timer; move or up cancels it; when it fires, open the menu and
    swallow the click.
  - **Right-click:** `onContextMenu` calls `preventDefault` and opens the menu.
  - **⋯ button:** shown on `:hover` and `:focus-within` (always shown on `hover: none` only inside the deeper dive), and
    reachable by keyboard.
  - **The menu:** a popover list of buttons. Esc or a click outside closes it, using the same listener pattern as
    `components/Select.tsx`.

## Complexity Tracking

None.
