# Contract: practice entry on the wire

Travels inside the existing scouting sync (`POST/GET /api/scout/sync`) as `{ kind: "entry", id, at, data }` where
`data` is a [PracticeEntry](../data-model.md). No server change: the route already accepts any entry object ≤ 50 KB.

```json
{
  "kind": "entry", "id": "lq3k2a8x9f", "at": 1797206765000,
  "data": {
    "id": "lq3k2a8x9f", "kind": "practice", "season": 2026, "event": "PRACTICE", "team": 0,
    "name": "Run 9", "type": "full", "session": "practice", "driver": "Alex", "volt": 12.9, "scout": "Darren",
    "started": 1797206600000, "dur": 158, "at": 1797206765000,
    "taps": [[3.5, "m"], [3.9, "m"], [4.3, "x"], [40.1, "m"], [52.4, "t"]]
  }
}
```

Clients that predate this spec drop it silently (`isEntry` rejects unknown kinds), so mixed versions are safe.
