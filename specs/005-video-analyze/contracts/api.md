# Web API: 005-video-analyze

All routes: `requireMember()`; auth off → open, `team_id is null`. Job rows outside the member's team → 404.

| Route | Body → Response |
|---|---|
| `GET /api/jobs` | → `{jobs: [{id, source, event, status, error, created_at, worker_at, matches: [{match, status}]}]}` newest 20 |
| `POST /api/jobs` | `{source, url?, event, matches: [{match, start_s, teams}]}` → `{id}`; status uploading / queued |
| `GET /api/jobs/[id]` | → job + matches (no jpeg) + `camera`, `has_calib`, `offline` (active status and `worker_at` older than 2 min) |
| `POST /api/jobs/[id]/uploaded` | `{url}` (must be a `*.blob.vercel-storage.com` URL) → `{ok}`; uploading → queued |
| `GET /api/jobs/[id]/frame/[match]` | → `image/jpeg` assign frame |
| `POST /api/jobs/[id]/taps` | `{match, taps: [{slot,x,y}]}` → `{ok}`; only in needs-input |
| `POST /api/jobs/[id]/start` | `{fewer?: boolean}` → `{ok}`; 400 if calib missing or taps missing; needs-input → processing |
| `POST /api/jobs/[id]/retry` | → `{ok}`; failed → queued |
| `POST /api/upload` | `@vercel/blob` `handleUpload` body; `clientPayload` = job id (must be uploading, same team) |
| `POST /api/vision/[event]/[match]/pin` | `{pinned}` → `{ok}` |

Existing, reused unchanged: `GET /api/frame/[camera]`, `POST /api/calib/[camera]` (calibration of `job-xxxxxxxx`).
