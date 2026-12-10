# Data model: 003-scout-merge

## SeasonStats (server, `web/lib/first.ts`, unchanged)

`{ active: number; s: Record<team, [opr, rank, auto, rest]> }`. `rest` = teleop + endgame OPR.
`active` = teams with any qual results that season. Rank 1 = best.

## RawStat (client, `web/scout/lib/events.ts`, Kyvan's tuple)

`[tot, rank, ranked, auto, dc, eg, rank-1, ranked-1, rank-2, ranked-2, rookieYear]`

| Field | Source |
|-------|--------|
| tot, rank, auto | current-season SeasonStats `[0]`, `[1]`, `[2]` |
| ranked | current-season `active` |
| dc, eg | current `[3]` × 0.75, × 0.25 |
| rank-1, ranked-1 | season-1 rank, season-1 `active` (null if the team is absent) |
| rank-2, ranked-2 | season-2 rank, season-2 `active` (null if absent) |
| rookieYear | always null |

Teams with no current results have null in `tot`/`rank` and get a projection (Kyvan's `toStats`).

## TeamStat (client output, Kyvan's)

`{ opr, rank | null, pct, tier, proj?: string, parts?: {auto, tele, eg} }`. `proj` is set for projections.

## NorcalEvent (Kyvan's, `web/lib/norcal.ts`)

`{ qt, date, name, location, short, capacity, registered, phase, url, teams: {num, name}[] }`.
Matched onto FIRST events by `matchNorcal`/`norcalFor`. It is used only while FIRST's team list for that event is empty.
