# Contract: award model (009)

Internal only: there are no routes or APIs. Two parts depend on this contract, and tests check each.

## 1. `awardHistory.json`, written by `web/scripts/awards_fit.py`, read by `awardData.ts`

```ts
{ fitted: string, weights: { shared: number[], dev: Record<string, number[]> },
  sigma0: number,                                       // new; absent = 0
  backtest: Record<string, { n: number, top3: number, random3: number }>,
  events: AwardEvent[] }
```

The features (order and meaning) are the same six as 008. Python's `build()` and TypeScript's `features()` must stay
identical; `tests/awards.test.ts` "odds match the Python fit" checks this.

## 2. `awards-parity.json`, the fixture

```ts
{ season: number, code: string,
  odds: Record<award, Record<team, number>>,            // full-field softmax, as 008
  jsr: Record<team, number> }                           // new
```

## 3. `predict()` (the TypeScript model API)

```ts
predict(model: AwardModel, history: AwardEvent[], target: Target, fixed?: Record<string, number>): Prediction
awardOdds(model, history, target, award): Map<number, number>   // unchanged: full field, no σ, no marks
```

Guarantees:
- **Deterministic.** Seeded by `${season}/${code}`, plus the sorted marks, so the same marks give the same numbers.
- **No marks** gives the same result as passing `{}`.
- **For every team**, Σ `by` = `any` ≤ 1. Across all teams, Σ `any` = the number of awards that can be given.
- **A marked team** has `by[award]` = 1 and `any` = 1.
