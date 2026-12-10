# Research: 003-scout-merge

## R1. Can FIRST supply past-season ranks fast enough?

- **Decision**: Yes. Reuse `seasonStats()` for `season-1` and `season-2`, and cache them for days.
- **Rationale**: Measured cold builds locally against the live FIRST API (2026-12-09):
  2025 has 1,853 events and 8,276 teams with results in **12.0s** (230KB JSON); 2024 has 1,681 events and 7,467 teams in **9.9s** (208KB).
  Both fit easily under Vercel's 300s `maxDuration`. Finished seasons never change, so a long cache makes this a one-time cost.
- **Alternatives considered**: FTCScout for history only (puts a third source back; the user rejected it); dropping projections
  (loses Kyvan's feature).

## R2. Endgame split

- **Decision**: Teleop+endgame from FIRST splits 75/25 into `dc`/`eg`.
- **Rationale**: The FIRST hybrid schedule exposes only final, foul, and auto points, so a per-team endgame OPR would mean
  fetching per-match score details for every event (about 2× the calls). 75/25 matches Kyvan's own fallback ratio (0.6/0.2 of the total).
- **Alternatives considered**: An endgame OPR from `/scores` details. Add it if starting-EPA endgame accuracy turns out to matter.

## R3. Rookie year

- **Decision**: `null`. No-history teams get Kyvan's 0.35 default instead of the 0.3 rookie level.
- **Rationale**: FIRST's rookie year comes from the paged `/teams` listing (about 8k teams, about 20 pages). The 0.05 percentile difference
  doesn't justify that crawl.

## R4. OPR spread

- **Decision**: Drop `loadSpread`. Kyvan's fallback (sorted current-season OPRs) becomes the main path.
- **Rationale**: His spread query sampled FTCScout percentiles because the client only had a subset of teams. The FIRST stats
  payload already has every team with results, so the fallback is the exact distribution.

## R5. Client cache size

- **Decision**: Store the current season's 4-column map in full, and only `rank` per team for past seasons, plus `active`.
- **Rationale**: Keeps three seasons together at about 400KB in `localStorage`, well under the about 5MB budget shared with region caches.

## R6. norcalftc.org availability

- **Decision**: Merge Kyvan's scraper as-is.
- **Rationale**: The status page answered with 20 `qtnum` events on 2026-12-09, and his route already caches 15 minutes server-side and fails soft.
