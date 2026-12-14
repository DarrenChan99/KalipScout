# Data model: spec 013

## PracticeEntry (stored; `web/scout/lib/store.ts`, kind of `Entry`)

| field | type | rule |
|---|---|---|
| `id` | string | `newId()`, ≤ 80 chars |
| `kind` | `'practice'` | literal |
| `season` | number | `2026` (BIOBUZZ) |
| `event` | string | always `'PRACTICE'`, so no event view ever matches it |
| `team` | number | `0` (the run belongs to the signed-in team via sync scoping) |
| `name` | string | 1–40 chars, trimmed; default `Run N` (N = runs on this team + 1) |
| `type` | `'full' \| 'auto' \| 'tele' \| 'free'` | match type |
| `session` | `'practice' \| 'scrim'` | |
| `driver` | string | 0–30 chars, trimmed |
| `volt` | number \| null | 0–16 V, one decimal; null when blank |
| `scout` | string | display name of who tapped ('' when sign-in is off) |
| `started` | number | epoch ms when Start was pressed |
| `dur` | number | seconds of run time (pause-adjusted), ≥ 0 |
| `taps` | `[number, 'm'\|'x'\|'t'\|'u'][]` | t = match seconds (pause-adjusted, 2 decimals), sorted; ≤ 2000 taps |
| `at` | number | epoch ms of last change (sync: newest wins) |
| `deleted` | boolean? | tombstone |
| `uid` | string? | set by sync |

`isEntry` accepts it when `kind === 'practice'`, `Array.isArray(taps)` and the shared fields have their types.

## Derived (never stored; `web/scout/lib/practice.ts`)

- **Volley** `{ t, made, miss, shot, short, seq: boolean[], last }`: taps within 3 s (`GAP`) of the previous tap.
  `short = shot < 3`.
- **Tip** `{ t, auto }`: auto when the count of made since the last tip reaches 8; manual on `t`; `u` removes the
  last auto tip and adds 8 back to the count.
- **Stats** `{ vols, short, made, shot, acc, bpv, med, q1, q3, spread, tips, cyc[], cmed, gaps[] }`: gaps start at a
  non-short volley and don't cross the transition (one at < 30 s, next at ≥ 38 s).
- **Streak**: trailing gaps within 15% of the median gap, needs ≥ 3 gaps.

## Timing per match type (`practice.ts`, constants from `web/lib/game.ts`)

| type | start | end | countdown | audio |
|---|---|---|---|---|
| full | 0 | 158 | 3.1 s | seek `start − 3.1 + 4.0` |
| auto | 0 | 30 | 3.1 s | same; buzzer allowed to finish (1.6 s) |
| tele | 38 | 158 | 3.1 s | same (track's teleop 3·2·1) |
| free | 0 | none | none | none |

## State: live run (in memory in `Live.tsx`)

`pre → running ⇄ paused → saved`; `running/paused → pre` on Discard. A run is written to the store on Stop (and on
every settings change after that). Discard before Stop writes nothing.
