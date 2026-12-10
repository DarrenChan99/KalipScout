# Feature Specification: JSR (Judged Strength Rating) and live award what-if

**Feature Branch**: `009-award-joint-model`

**Created**: 2026-12-10

**Status**: Draft (design agreed in brainstorm, 2026-12-10)

**Builds on**: `specs/008-award-predictor` (keeps its data, screens and rules unless changed here). Evidence: `research.md`.

**Input**: "I just like what matches the real life dataset … a clear methodology that can be described like EPA does
to other people with clear math behind it … a sense of who is in contention for what … an EPA like score for
uncertainty and … simulate on the fly as the awards are handed out (a hover or right-click, not always shown)."
Later: "judged rating is fine or a short acronym" → **JSR**; "a deeper dive to see individual award numbers"; "look at
all the teams at an event as a whole"; live mode on phone and desktop equally.

## Goal

One number per team, JSR, that can be explained in two sentences, like EPA. From it, a simulation of the whole event
gives each team's chance at each judged award. During the ceremony, anyone can mark awards as they're announced and
see the rest update.

## The method (the paragraph we tell people)

> **JSR** is a team's judging strength from its past NorCal awards, in log-odds: 0 is a returning team that has never
> won a judged award, and +1 means e ≈ 2.7 times the odds of that team at a typical award. Each team also has a
> **lean** per award (where its strength tends to land). At an event, Inspire is picked first; each next award goes
> to a team that hasn't won one yet, with chances proportional to e^(JSR + lean) among the teams still eligible.
> The event is simulated 2,000 times, with each team's JSR drawn from its ± range each time, and a team's chance is
> how often it wins.

## How it works

1. **History** (unchanged from 008): 1st counts 1, 2nd 0.5, 3rd 0.25; each season back counts half.
2. **Score.** For team *t* and award *a*, z(t,a) = features(t,a) · (shared weights + award weights), with 008's six
   features.
3. **JSR and lean.** JSR(t) = the average of z(t,a) over the awards given this season, minus the same average for a
   returning team with no awards. lean(t,a) = z(t,a) − average. So z = JSR + lean + a constant per award, and the
   odds don't depend on the split. The split exists only so the number can be explained.
4. **Fit to match the draw (research model E).** Each award's weights are fitted only against teams not already
   picked by an earlier award in the draw order (Inspire, Think, Connect, Innovate, Control, Design, Reach, Sustain,
   Motivate). That is a sequential (exploded) logit. The fitted model and the simulated one are therefore the same
   process. In the research, this beat today's model on held-out log loss and stayed calibrated on "any award".
5. **Uncertainty (±).** σ(t) = σ₀ / √(1 + events seen, decayed like history). A new team is widest. Each simulated run
   adds one draw from N(0, σ(t)²) to every z(t,·), so a team that is "on" that day is on for all awards. σ₀ is chosen by
   the rolling backtest from {0, 0.25, 0.5, 0.75, 1, 1.5}. If 0 wins, the ± is not shown, since that means the history
   can't tell how sure to be.
6. **Whole event.** The simulation runs all awards together, so every award goes to someone, no team wins two, and a
   team's chance depends on who else is there. Because a team wins at most one judged award, its **expected awards
   equals its chance of any award**, shown as one number.
7. **Live what-if (importance sampling).** Marked winners are fixed. In each run, each award in draw order:
   - **Marked award:** its team is forced, and the run's weight is multiplied by that team's chance among the teams
     still eligible.
   - **Unmarked award:** the draw excludes teams marked for other awards, and the weight is multiplied by
     (1 − their combined chance).
   - **Result:** chances are weighted averages over runs. This is exact, not an approximation, and wastes no runs.

## Requirements

### Model

- **FR-1** 008's FR-1 (no peeking), FR-2 (no repeat Inspire before championships), FR-3 (which awards), FR-5 (seeded),
  FR-6–FR-10 (data, privacy) still hold.
- **FR-2** Weights are fitted as in "How it works" 4. The backtest, the too-close-to-call table and the parity fixture
  use the **full field**, as at prediction time, never fields that already exclude real winners.
- **FR-3** σ₀ is chosen per refit by the rolling backtest (each test season scored with weights from earlier seasons)
  and stored in the JSON.
- **FR-4** Too close to call (008 FR-4) stays, recomputed under the new model.
- **FR-5** Live what-if gives the same numbers as plain simulation when nothing is marked, and the same as
  "simulate, then keep only runs that match" when something is (a test checks this within 2 points).
- **FR-6** Marking is impossible when it contradicts the rules: a team can't be marked for two awards, and a team
  already holding this season's Inspire can't be marked Inspire before championships.

### Screens

- **FR-7 Team row:** team, JSR (and ± if shown), chance of any award, Inspire chance, top two leans. Sorted by chance
  of any award.
- **FR-8 Deeper dive:** opening a team shows its chance at every award given, its JSR ± with one line of meaning
  ("about 2× the odds of a returning team with no awards"), and the past awards behind it (008 FR-12).
- **FR-9 Contention:** each award card lists teams until 80% of that award's chance is covered, at most 5, each at
  least 5%, or "Too close to call".
- **FR-10 What-if is hidden until asked for.**
  - **Phone:** long-press (500 ms) a team row or award line.
  - **Desktop:** right-click, or a "⋯" button that appears on hover or focus.
  - **Discoverable either way:** the deeper dive also has a "What if…" link, so the gestures aren't the only route.
  - **The menu:** "Won ⟨award⟩" for each award still open, and "Clear".
- **FR-11 While anything is marked:** a bar reads "What-if: N awards marked · Reset". Marked awards show as winners,
  and every number updates within 100 ms of a mark.
- **FR-12** Marks live in the page only: not saved, not shared, gone on reload. Posted FTCScout awards are *not* fixed:
  they show as winners beside the prediction (008 FR-13), and their awards can't be marked. FTCScout posts all awards
  at once after the event, so fixing them would only hide the prediction.
- **FR-13** 008's screens, honest label, hidden cases and team history line otherwise stay. The history line adds JSR.

## Success criteria

- **SC-1** On a paired backtest against today's model (same events, same seeded draws), log loss is no worse, and
  AUC for any award is at least 0.75.
- **SC-2** 008's SC-2 calibration (each bin of 40 or more within 10 points) holds for any award.
- **SC-3** The fit script prints the contender check (teams at ≥ 20% Inspire: said against actual, for Inspire and
  for other awards), so it stays visible on every refit.
- **SC-4** Python and TypeScript agree within 0.001 on per-award odds and JSR for the saved event.
- **SC-5** Tests cover: JSR is 0 for a returning team with no awards; what-if equals rejection sampling; with nothing
  marked, what-if equals plain simulation; a contradictory mark is refused; chances for a team sum to its any-award
  chance; 008's existing tests.
- **SC-6** The tab works at 390px with no sideways scroll. The menu opens by long-press on touch, by right-click, and
  by keyboard (the ⋯ button).

## Known limits

- Still history only: no portfolio, interview or robot data.
- Few 2nd and 3rd places since 2024, so leans for awards other than Inspire are weak, and some stay too close to call.
- The research found the Elo-style rating added nothing measurable, so it is not built. JSR plus its ± is the
  EPA-like part.

## Out of scope

Shared or saved what-if sessions, other regions, Dean's List, Judges' Choice and Compass, 2nd- and 3rd-place
predictions, robot EPA as an input.
