# Feature Specification: Award predictor

**Feature Branch**: `008-award-predictor`

**Created**: 2026-12-10

**Status**: Draft (design approved in brainstorm, 2026-12-10)

**Input**: "Like EPA, but EPA for awards. Based on past awards, predict each team's likelihood of getting an award,
and which award, at the different events, based on all the other teams who are there."

## Goal

For any NorCal event with a team list, say how likely each team is to win a judged award, and which ones. Where the
history can't tell the teams apart, say that instead of showing a made-up number.

**Assumed, not asked for**: NorCal only; judged awards only (alliance awards come from matches, which EPA already
predicts); anyone can see it, like Rankings, because the data is public.

## Evidence (throwaway backtest, 2026-12-10)

FTCScout, NorCal, 2021–2026: 95 qualifiers, league tournaments and championships, 18.8 teams each on average, 666
first-place judged awards. Tested on 2023–2026. Weights came from earlier seasons, and a team's record from events
on earlier dates.

| Prediction | Model | Random |
|---|---|---|
| Inspire winner is the top pick (61 awards) | 36% | about 6% |
| Inspire winner is in the top 3 | 62% | about 17% |
| Share of the 5 likeliest teams that won any judged award | 69% | 43% |

"Any award" chances can be trusted: said 35%, happened 32%; said 57%, happened 62%; said 72%, happened 79%. The chance
that a winner was ranked above a non-winner (AUC) was 0.77.

| Award | Tested | Winner in top 3 (random about 17%) |
|---|---|---|
| Inspire | 61 | 62% |
| Control | 60 | 33% |
| Sustain | 24 | 33% |
| Innovate | 60 | 32% |
| Think | 61 | 31% |
| Design | 61 | 31% |
| Motivate (not given since 2025) | 37 | 27% |
| Reach | 24 | 17% |
| Connect | 61 | 15% |

Two patterns held every time, and the model uses both. They are seen in the data, not checked against FIRST's rules.
- No team won two first-place judged awards at one event (666 of 666).
- No team won Inspire twice in one season before championships (89 winners, who came back to 25 later events).

Counting past wins of the same award did about as well at naming the exact winner, but gives no percentages.

## How it works

> Superseded by `specs/009-award-joint-model` (sequential fit, JSR, uncertainty, what-if). The steps below describe
> the original 008 model.

1. **History.** A 1st place counts 1, 2nd counts 0.5, 3rd counts 0.25. Each season back counts half as much.
2. **Rating.** Per team and award, a weighted sum of: past results in that award, in all judged awards, and in Inspire
   (each as log(1 + total)); judged results per event attended; judged results this season; and whether the team is new.
   All awards share one set of weights, each with a small adjustment of its own.
3. **Odds.** A team's chance at an award is exp(its rating) over the sum of exp(rating) for every team there. The
   same team therefore has better odds at a weaker event.
4. **One award each.** Simulate the event 2,000 times: draw Inspire first, then the rest, skipping teams that already
   won one. How often a team wins is its chance, both per award and for any award.

## Requirements

### Model

- **FR-1 No peeking.** A prediction uses only awards from events that started on an earlier date. This also applies
  when looking at a past event.
- **FR-2 Inspire.** Before championships, a team that already won Inspire this season can't win it again.
- **FR-3 Which awards.** Use the awards given at NorCal events this season; if there are none yet, last season's.
  For 2026: Inspire, Think, Connect, Innovate, Control, Design, Reach, Sustain.
- **FR-4 Too close to call.** Show percentages for an award only if it has at least 30 tested results and the winner was
  in the top 3 at least 1.5 times as often as random. Otherwise show "Too close to call". Today that leaves out
  Connect and Reach (no better than random) and Sustain (too few results). It is worked out again on every refit.
  Those awards still count toward "any award", since someone wins them.
- **FR-5 Same answer every time.** The simulation is seeded by event, so a reload gives the same numbers.

### Data

- **FR-6 Past seasons** ship as one JSON file: each team's results by season, events attended, the weights, and each
  award's backtest result. A script rebuilds it from FTCScout; run it once a season.
- **FR-7 This season** loads from FTCScout in one request and is cached for 6 hours, like the app's other FTCScout data.
- **FR-8 Team list** is the one the event page already uses, including NorCal registrations before FIRST posts it.
- **FR-9 Failure.** If FTCScout is down, predict from past seasons and say this season's awards are missing. A team with
  no NorCal history is marked "no history", since it may have won awards elsewhere.
- **FR-10 Privacy.** Never request or store Dean's List names (FTCScout's `personName`).

### Screens

- **FR-11 Awards tab on the event page.** Teams ranked by chance of any judged award, with their Inspire chance and up to
  two likeliest awards. Below, each award with its top 3 teams, or "Too close to call". Uses the new award icons.
- **FR-12 Why.** Opening a team shows the past awards behind its number.
- **FR-13 Afterwards.** Once awards are posted, mark the actual winners beside the prediction.
- **FR-14 Team history page.** The same numbers for the team's upcoming NorCal events.
- **FR-15 Honest label.** One line on the tab: based on past awards only; it can't see this year's portfolio or
  interview.
- **FR-16 Where it's hidden.** League meets, events outside NorCal, and events with no team list.

## Parts

| Part | Does |
|---|---|
| `web/scripts/awards_fit.py` | Downloads history, fits the weights, runs the backtest, writes the JSON |
| `web/scout/lib/awardModel.ts` | Pure: history + weights + team list → chances. No network, no React |
| `web/scout/lib/awardData.ts` | Loads the JSON and this season's awards, with the cache |
| `web/scout/views/Awards.tsx` | The event tab; `TeamHistory.tsx` reuses its numbers |

No new app dependencies, database tables or server routes.

## Success criteria

- **SC-1** The real script's backtest gives AUC of at least 0.75 for any award, and the Inspire winner in the top 3 at
  least 55% of the time.
- **SC-2** In every "any award" group of 40 or more predictions, what was said and what happened differ by at most 10
  points.
- **SC-3** Python and TypeScript agree on ratings and odds for the same event, within 0.001 (a saved test case).
- **SC-4** Tests cover: no peeking, the Inspire rule, one award per team, same seed same numbers, an event of all-new teams
  (equal odds), and fewer teams than awards.
- **SC-5** The tab works at 390px wide with no sideways scroll.

## Known limits

- It knows history, not this year's work. A strong new team looks average until it wins something.
- Since 2024 FIRST's data rarely lists 2nd and 3rd place except for Inspire, so recent history says less.
- Championships are rare in the test data, so trust those numbers less.

## Out of scope

Other regions, alliance awards, Dean's List, Judges' Choice and Compass, robot performance or portfolio scores as inputs,
and choosing which award to aim for. Adding robot EPA is the first thing to try if this proves useful.
