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

## Correction
`match, event id or new event, field, value, author, time`. Applied after events are computed. Stored apart from the analysis, so re-running keeps it.

## Benchmark entry
`video, match, start, camera (fixed or handheld), split (dev or test), official result, checked clips`. Split is by event and video, never by frame.
