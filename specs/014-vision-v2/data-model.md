# Data Model: Vision v2

## Tracks file: `out/<event>/<match>.tracks.npz`
| Array | Contents |
|---|---|
| `meta` | JSON: video, fps, size, match start, model version, format version |
| `t` | time per analyzed frame |
| `cam` | camera matrix per frame, NaN when the field wasn't found |
| `cam_err` | fit error per frame, px |
| `det` | frame index, class, box, confidence, source |

Ball and robot tracks are computed from `det`, so linking can change without the GPU.

## Event
`t, kind (launch, score, miss, bounce_out, tip, pickup, leave, park), alliance, slot or null, conf, evidence`

## Livestream job: `web/.vision/<id>/`
- `request.json`: as for a match, plus `kind: "stream"`.
- `result.json`: `youtube_id, title, duration_s, event {code, name} or null, matches` (from `kscout/stream.py`), `official` (official matches played during the stream), `missing` (their names, if not found), or `fix {kind: "event"}`.
- A match queued from it is a normal job, plus `stream` and `n` (its list and place in it), `section` (start in the stream, s), `stream_s`, `teams`, `event` and `official` (match id), `lost` and `gap` (seconds missing, and from when). Its result has `video_offset_s` and `video_from_s` in stream time, and `check`.

## Correction
`match, event id or new event, field, value, author, time`. Applied after events are computed. Stored apart from the analysis, so re-running keeps it.

## Benchmark entry
`video, match, start, camera (fixed or handheld), split (dev or test), official result, checked clips`. Split is by event and video, never by frame.
