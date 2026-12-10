# Spec: Merge Kyvan's NorCal + projection work onto the FIRST-API app

**Branch**: `003-scout-merge` · **Date**: 2026-12-09 · **Status**: Approved (design reviewed in chat)

## Goal

One scouting app where FIRST's FTC Events API is the backbone (schedules, scores, rankings, season OPR)
and norcalftc.org fills NorCal team lists before FIRST posts them. Every feature on Kyvan's
`origin/add-scout-app` (4 commits past `bfad401`) keeps working, with no FTCScout calls anywhere.

## Background

- `cf111df` (main) moved all event data from FTCScout to FIRST.
- Kyvan's branch forked before that and adds: `/api/norcal` scraper, NorCal event matching,
  projected strength from past seasons, strength-seeded starting EPA, ranking columns, schedule strength, UI polish.
- His only remaining FTCScout dependency is the season-stats loader in `web/scout/lib/events.ts`
  (`quickStats` for this + two prior seasons, and a `tepRecords` OPR-spread query).
- Trial merge conflicts: `web/scout/lib/events.ts`, `web/scout/views/EventList.tsx`, `web/scout/views/Preview.tsx`.

## Decisions (made with the user)

1. **Past-season data comes from FIRST.** The server builds season stats for `season-1` and `season-2`
   the same way it does for the current season; finished seasons are cached for days.
2. **Team-list precedence:** norcalftc.org until FIRST posts a team list, then FIRST (Kyvan's existing rule).
3. **Projection math stays on the client** (Kyvan's `toStats`), fed by FIRST stats instead of FTCScout.

## Requirements

- FR1: `/api/first?kind=stats` returns per team `[opr, rank, auto, teleop+endgame]` (currently trimmed to `[opr, rank]`).
- FR2: `stats(season)` for a finished season (`season < SEASON`) caches for days.
- FR3: Client `loadStats` fetches stats for `season`, `season-1`, `season-2` in parallel and builds Kyvan's tuple
  `[tot, rank, ranked, auto, dc, eg, rank-1, ranked-1, rank-2, ranked-2, rookieYear]`.
- FR4: Endgame is not split by FIRST's schedule data; teleop+endgame splits 75/25 (Kyvan's default 0.6/0.2 ratio).
- FR5: `rookieYear` is null (FIRST would need a full team-list crawl); no-history teams get the 0.35 default.
- FR6: Kyvan's `loadSpread` (FTCScout) is removed; the spread comes from all current-season teams (his existing fallback).
- FR7: `/api/norcal`, `web/lib/norcal.ts`, `web/scout/lib/norcal.ts` merge as-is; user-facing copy says "FIRST", not "FTCScout".
- FR8: Past-season failure degrades to the "no results in the last two seasons" default; current stats still show.
  norcalftc.org failure leaves FIRST's list in place.

## Non-goals

- No FTCScout, no new dependencies, no server-side projection.
- No per-event stats caching in Neon (revisit only if cold builds are too slow on Vercel).

## Success criteria

- `main` contains Kyvan's 4 commits plus the resolution; typecheck, build, and tests pass.
- A unit test covers the tuple builder + projection (team with results, projected team, no-history team).
- Local smoke check: a NorCal event with no FIRST team list shows norcalftc.org registrations.
- Push to `main` (Vercel deploy) happens only after the user confirms.
