# Implementation Plan: Merge Kyvan's NorCal + projection work onto the FIRST-API app

**Branch**: `003-scout-merge` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-scout-merge/spec.md`

## Summary

Merge `origin/add-scout-app` (Kyvan, 4 commits) into `003-scout-merge` (= main `cf111df`). Keep his
norcalftc.org registrations, past-season projections, strength-seeded EPA, and UI; replace his last
FTCScout dependency (season stats in `web/scout/lib/events.ts`) with FIRST-computed stats for the
current and two prior seasons, served by the existing `/api/first?kind=stats` route.

## Technical Context

**Language/Version**: TypeScript 5, Node (type-stripping `.ts` tests)

**Primary Dependencies**: Next.js 16.5.1 (App Router, `"use cache"`), React 19.3.1. No new dependencies.

**Storage**: Next remote cache (server), `localStorage` (client). Neon is untouched.

**Testing**: `node --test tests/*.test.ts` (`npm test`), `tsc`, `next build`

**Target Platform**: Vercel (serverless functions, `maxDuration` 300s); phone + desktop browsers

**Project Type**: Web app (Next.js, single project under `web/`)

**Performance Goals**: Cold past-season stats build within one function call. Measured: 2025 = 12.0s, 2024 = 9.9s (see research.md)

**Constraints**: No FTCScout. Gentle on norcalftc.org (4 concurrent fetches, 15-minute server cache). `localStorage` budget about 5MB

**Scale/Scope**: About 8k teams per season, 3 seasons, 10 merged files plus 3 conflicts

## Constitution Check

`.specify/memory/constitution.md` is still the unfilled template, so there are no project gates.
Working rules followed instead: no new dependencies, smallest diff that keeps Kyvan's code recognizable,
one runnable test for the new non-trivial logic. **PASS** (pre- and post-design).

## Project Structure

### Documentation (this feature)

```text
specs/003-scout-merge/
├── spec.md
├── plan.md              # this file
├── research.md
├── data-model.md
├── quickstart.md
└── contracts/
    ├── api-first-stats.md
    └── api-norcal.md
```

### Source Code

```text
web/
├── app/api/first/route.ts     # stats kind: return [opr, rank, auto, rest] (was [opr, rank])
├── app/api/norcal/route.ts    # from Kyvan, as-is
├── lib/live.ts                # stats(): days-long cache for finished seasons
├── lib/norcal.ts              # from Kyvan, as-is (server scraper)
├── scout/lib/events.ts        # CONFLICT: Kyvan's toStats/projection + FIRST 3-season loader; drop gql/loadSpread
├── scout/lib/norcal.ts        # from Kyvan, as-is (matching)
├── scout/lib/model.ts         # from Kyvan (prior EPA), auto-merges
├── scout/EventApp.tsx         # from Kyvan, auto-merges; copy FTCScout → FIRST
├── scout/views/EventList.tsx  # CONFLICT: Kyvan's NorCal merge + main's FIRST loader; copy FTCScout → FIRST
├── scout/views/Preview.tsx    # CONFLICT: Kyvan's strength table + main's FIRST loader; copy FTCScout → FIRST
├── scout/views/Rankings.tsx   # from Kyvan, auto-merges
└── tests/strength.test.ts     # NEW: tuple builder + projection
```

**Structure Decision**: Single Next.js project in `web/`, following the existing `lib/` (server) and
`scout/lib/` (client) split. No new modules except the test.

## Steps

1. `git merge origin/add-scout-app`. Take Kyvan's side for non-data hunks and main's side for the data-source hunks.
2. Server: widen the `kind=stats` payload to 4 columns, and give finished seasons a days-long `cacheLife`.
3. Client `events.ts`: export a pure `buildRaw(cur, prev1, prev2)` that turns three seasons into Kyvan's tuple, then call his `toStats`.
   Store the current season in full and only `{active, rank}` for past seasons.
4. Delete `loadSpread`, `readSpread`, and the `gql` import. The spread comes from current-season teams.
5. Copy pass: `grep -rn FTCScout web/scout` should only hit comments about history; user-facing strings say FIRST.
6. Test, typecheck, build, smoke check (quickstart.md).
7. Commit, then ask before fast-forwarding `main` and pushing.

## Complexity Tracking

None.
