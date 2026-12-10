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

---

## Decisions for spec 009 (after the user chose "match the data, explain it like EPA")

**Decision: model E (sequential logit), no temperature.** It matches the draw exactly, has the best honest log loss, and
is calibrated. The user asked for what matches past seasons, not for a particular split. *Alternatives:* A (kept as
the baseline), B/D (order-free, wrong for awards), and temperature (honest tuning lands at 0.8–1.0 on a flat surface,
not worth a parameter).

**Decision: uncertainty σ(t) = σ₀ / √(1 + events seen, decayed), one draw per team per run, σ₀ = 0.75.** Backtest of E
(held out 2023–2025, seeded per event):

| σ₀ | 0 | 0.25 | 0.5 | **0.75** | 1 | 1.5 |
|---|---|---|---|---|---|---|
| log loss | 2.700 | 2.697 | 2.690 | **2.686** | 2.694 | 2.695 |

With σ₀ 0.75, any-award calibration is within 7 points in every bin, the worst being said 0.90 / happened 0.83 (n=81).
Today's model scores 2.712 on the same measure, so the change is worth about 0.026 per award. σ₀ is re-chosen from
this grid on every refit. *Alternatives:* per-award noise (independent per award: it loses the "on that day"
correlation and adds nothing the per-award weights don't), and posterior variance of the weights (that is the
uncertainty of the model, not of the team).

**Decision: JSR reference needs no constant.** A returning team with no awards has every feature at 0, so z = 0 for
every award, and JSR(t) = mean over the awards given of z(t,a).

**Decision: live what-if by sequential importance sampling** (exact for the sequential model; see spec "How it works"
7). *Alternative:* rejection sampling, which is exact but throws away most runs once 3 or more awards are marked.

**Decision: no Elo rating.** It showed no gain at k 0.2 or 1 (table above).

**Trap to avoid (from review):** the fit rows exclude real earlier winners. The backtest, the too-close-to-call table
and the parity fixture must use full-field rows, or they score using the answer.

## Correction during implementation (exact scoring)

The tables above scored each award by counting simulated wins. With 2,000 runs, a long-shot winner sometimes got 0
wins and hit the 1e-4 log-loss floor, and σ hid that by spreading chance onto long shots. `awards_fit.py` now adds
each eligible team's exact chance at every draw (Rao–Blackwellization: same expected value, no false zeros). On the
real refit (FTCScout 2021–2026, held out 2023–2026):

| | Log loss | Any-award AUC | Contenders: Inspire said / got | Contenders: other award said / got |
|---|---|---|---|---|
| Today's model (008), σ₀ 0 | 2.699 | 0.774 | 0.35 / 0.39 | 0.46 / 0.39 |
| Model E, σ₀ 0 | 2.685 | 0.781 | 0.36 / 0.40 | 0.54 / 0.38 |
| **Model E, σ₀ 0.75 (shipped)** | **2.684** | 0.779 | 0.35 / 0.40 | 0.53 / 0.39 |

So E's gain over 008 is real (0.015). σ adds almost nothing to accuracy (0.0015): the ± is an honest statement of how
much history a team has, not an accuracy gain. E still over-says a strong Inspire contender's chance at a second award;
the refit prints this line every time.
