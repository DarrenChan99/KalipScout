# Web API: 005-video-analyze

All routes: `requireMember()`; auth off → open, `team_id is null`. Job rows outside the member's team → 404.

| Route | Body → Response |
|---|---|
| `GET /api/jobs` | → `{jobs: [{id, source, event, status, error, created_at, worker_at, matches: [{match, status}]}]}` newest 20 |
| `POST /api/jobs` | `{source, url?, event, matches: [{match, start_s, teams}]}` → `{id}`; status uploading / queued |
| `GET /api/jobs/[id]` | → job + matches (no jpeg) + `camera`, `has_calib`, `offline` (queued/fetching/processing with neither `worker_at` nor `status_at` in the last 2 min), `stage`, `progress`, `worker: {state: offline\|busy\|this\|idle, seen_at, ahead}` (US5) |
| `POST /api/jobs/[id]` | `{action:"uploaded", url}` (Vercel Blob https URL; uploading → queued) · `{action:"taps", match, taps}` (needs-input only) · `{action:"start"}` (409 unless calibrated and every pending match has taps; → processing) · `{action:"retry"}` (failed → queued; non-done matches reset) → `{ok}` or 409 `{error}` |
| `GET /api/jobs/[id]/frame/[match]` | → `image/jpeg` assign frame |
| `POST /api/upload` | `@vercel/blob` `handleUpload` body; `clientPayload` = job id (must be uploading, same team) |
| `POST /api/pin/[event]/[match]` | `{pinned}` → `{ok}` |

Existing, reused unchanged: `GET /api/frame/[camera]`, `POST /api/calib/[camera]` (calibration of `job-xxxxxxxx`).
