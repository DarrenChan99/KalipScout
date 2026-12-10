# GET /api/first?kind=stats&season=YYYY

Same auth gate as the rest of the app.

**200** `{ "active": 8276, "s": { "<team>": [opr, rank, auto, rest], ... } }`
(values rounded to 0.1; was `[opr, rank]` before this change)

**400** `{ "error": "bad season" }` · **502** `{ "error": "FIRST's API didn't answer. Try again in a minute." }`

Cache: current season "hours"; `season < SEASON` cached for days.
Client calls it for `season`, `season-1`, `season-2`, all in parallel. Failures for past seasons are non-fatal.
