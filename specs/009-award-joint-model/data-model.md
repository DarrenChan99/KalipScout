# Data model (009)

Changes to spec 008's types in `web/scout/lib/awardModel.ts`. Anything not listed is unchanged.

## AwardModel (the JSON file, `awardHistory.json`)

| Field | Type | Rule |
|---|---|---|
| `fitted` | string | YYYY-MM-DD |
| `weights.shared`, `weights.dev[award]` | number[6] | Fitted on **fit rows** (fields exclude earlier-drawn winners) |
| `sigma0` | number | **New.** One of 0, 0.25, 0.5, 0.75, 1, 1.5; the best backtest log loss. Missing means 0 (old files still load) |
| `backtest[award]` | `{ n, top3, random3 }` | Scored on **full rows**, with the chosen σ₀ |
| `events` | AwardEvent[] | Unchanged |

## TeamChance (one per team in a prediction)

| Field | Type | Rule |
|---|---|---|
| `team`, `any`, `by`, `isNew`, `past` | as 008 | `any` = Σ `by` (one award per team), so it is also expected awards |
| `jsr` | number | **New.** Mean of z(t,a) over the awards given. 0 for a returning team with no awards |
| `sd` | number | **New.** σ₀/√(1 + seen). σ₀ for a new team. 0 when σ₀ is 0 |
| `lean` | Record<award, number> | **New.** z(t,a) − jsr |

## Prediction

| Field | Type | Rule |
|---|---|---|
| `teams`, `awards` | as 008 | `awards[i].top` becomes the contention list: teams in chance order until 80% is covered, max 5, each ≥ 5% |
| `fixed` | Record<award, team> | **New.** The marks and posted awards that were applied |
| `impossible` | boolean | **New.** True when no run matched `fixed`; `teams` then show 0 for everything |

## Fixed (what-if marks), UI state only

`Record<award, team>`, held in `Awards` component state. Rules:
- At most one team per award, and at most one award per team. Marking a team for a second award moves it.
- Inspire can't be marked for a team in `record().inspired` before championships.
- Posted FTCScout first places override marks for the same award.
- Cleared on reload or by "Reset". Never stored or sent.
