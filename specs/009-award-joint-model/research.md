# Research: should awards compete for teams differently? (009)

**Date**: 2026-12-10 · **Question** (from the user): a team in strong contention for Inspire shouldn't also be rated
high for another award, but there is a balance. Is there a better-founded way to model this than spec 008's?

**Method**: `experiment.py` (throwaway), run on `web/scout/lib/awardHistory.json` (NorCal 2021–2025). Rolling backtest:
fit on seasons before each test year (2023, 2024, 2025), predict that year. Random draws are seeded per event so the
models are compared on the same draws; log loss is compared on the same 417 awards, with a bootstrap SE over events.
Run: `uv run --no-project --with numpy --with scipy python -I specs/009-award-joint-model/experiment.py web/scout/lib/awardHistory.json`

## The fact the question rests on

Of 138 Inspire 2nd/3rd-place finishes, 80 (58%) won a different first-place award at the same event. Contenders do win
other awards, just not all of them. No team won two first-place judged awards at one event (666 of 666).

## Models tried

| | Fit each award against | Chances from | Math |
|---|---|---|---|
| A (today, spec 008) | every team at the event | draw Inspire, Think, … in order, skip teams already picked | softmax + sequential draw |
| B | teams that won no other award there | Gibbs sampling over whole assignments, no order | matching model, pseudo-likelihood (Besag) |
| D | Inspire: everyone; rest: no other winners | Inspire first, then Gibbs on the rest | B with Inspire priority |
| E | teams not picked by an earlier award in the draw order | same draw as A | sequential (exploded) logit, Plackett–Luce over awards: the fit matches the draw exactly |
| C/F | B/D plus an Elo-style rating (overall and per award, updated by surprise after every event) | as B/D | online gradient of the conditional logit, like EPA |

## Results (held out 2023–2025)

"Contenders" are teams the model gives at least a 20% Inspire chance (about 60 per model, so about ±6 points of noise).

| Model | Log loss per award | Any-award AUC | Contenders: Inspire said / got | Contenders: other award said / got |
|---|---|---|---|---|
| A today | 2.712 | 0.774 | 0.35 / 0.39 | **0.46 / 0.41** |
| B | 2.710 | 0.780 | 0.30 / 0.41 | 0.59 / 0.38 |
| D | 2.710 | 0.779 | 0.38 / 0.39 | 0.53 / 0.41 |
| E | 2.701 | 0.780 | 0.36 / 0.40 | 0.53 / 0.40 |
| E, non-Inspire temperature 0.8 | 2.693 | 0.779 | 0.36 / 0.40 | 0.49 / 0.40 |
| E, temperature 0.6 | 2.699 | 0.776 | 0.36 / 0.40 | 0.44 / 0.40 |
| A, temperature 0.6 | 2.724 | 0.762 | 0.35 / 0.39 | 0.38 / 0.41 |
| D + Elo (k 0.2 / 1) | 2.711 / 2.704 | 0.778 / 0.780 | 0.38–0.39 / 0.40–0.42 | 0.51–0.52 / 0.38–0.43 |

Paired log loss against A (positive means A is better): E −0.011 (SE 0.009); E at T 0.8 −0.019 (SE 0.007);
E at T 0.6 −0.013 (SE 0.007); A at T 0.6 +0.012 (SE 0.009).

Temperature chosen honestly (on the season before each test year): 0.9, 1.0 and 0.8. The surface is flat, so
the honest version of E sits at about T 0.9.

## What it means

1. **Order-free models are wrong for awards.** B lets Think pull a strong team away from Inspire, so it under-says
   Inspire and over-says the rest. Judging gives Inspire priority, and the models that keep that priority do better.
2. **Today's model already roughly gets the balance right.** For contenders it is calibrated on "any award"
   (0.81 said, 0.81 got), and the Inspire/other split is off by about 5 points each way, within noise.
3. **The fit that matches the draw (E) is better overall, but leans the other way on this question.** About 2 SE
   better log loss, but it gives contenders more chance at a second award (0.49–0.53 against 0.40 actual).
4. **Pushing contenders down (temperature 0.6) fixes the split but costs overall accuracy.** The data shows a
   trade-off here, not a free improvement.
5. **The EPA-style rating adds nothing measurable.** Counts of past awards, decayed by season, already carry what
   it carries, and recent seasons rarely post 2nd or 3rd places for non-Inspire awards.

## Open decision (for the user)

- Keep A, and change only the wording or display, or
- Switch to E at the honestly tuned temperature (better overall, slightly worse on this question), or
- E at temperature 0.6, chosen for this question (≈ A on the split, ~2 SE better log loss, but the temperature was
  picked by looking at the test years).
