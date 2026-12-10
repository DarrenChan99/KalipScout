# Data model: 005-video-analyze

All in `db/schema.sql` (idempotent; applied by `kscout migrate` and `web/scripts/migrate.mjs`).

```sql
vision_job(
  id uuid pk default gen_random_uuid(),
  team_id uuid null → team on delete cascade,        -- null = auth-off laptop mode
  created_by uuid null → app_user on delete set null,
  source text not null check in ('youtube','upload'),
  url text,                                          -- YouTube URL, or blob URL once uploaded (null while uploading)
  event text not null,                               -- FIRST event code, e.g. USCANOBEQ
  camera text not null,                              -- 'job-' || left(id::text, 8); row in camera
  status text not null default 'queued' check in
    ('uploading','queued','fetching','needs-input','processing','done','failed'),
  error text,
  worker_at timestamptz,                             -- heartbeat while fetching/processing
  status_at timestamptz not null default now(),      -- last status change; offline = active and max(worker_at, status_at) > 2 min old
  created_at timestamptz not null default now())
index vision_job_team (team_id, created_at desc)

vision_job_match(
  job_id uuid → vision_job on delete cascade,
  match text not null check (match ~ '^[A-Za-z0-9-]{1,16}$'),   -- e.g. Q12; used in file paths
  start_s real not null check (start_s >= 0),        -- AUTO start in the source
  teams int[] not null check (cardinality(teams) = 4), -- R1,R2,B1,B2; 0 = no robot
  assign_jpeg bytea,                                 -- t=0 frame; nulled when processed
  taps jsonb,                                        -- [{slot:'R1'|'R2'|'B1'|'B2', x, y}] in source pixels
  status text not null default 'pending' check in ('pending','done','failed'),
  error text,
  primary key (job_id, match))

vision_match + video_url text, + pinned boolean not null default false
```

`video_url` lives only in this column (not the match JSON): the worker sets it after `db.sync(path)` and prune nulls
it; `sync`'s upsert never writes `video_url`/`pinned`, so re-syncs can't resurrect a pruned blob.

### US5 additions
```sql
vision_job + stage text,          -- e.g. 'Q12 · Tracking robots'; null outside queued/fetching/processing
           + progress real        -- 0-1 for the current stage, null = indeterminate
vision_worker(id int pk default 1 check (id = 1),
  seen_at timestamptz not null,   -- every poll (5 s), heartbeat (10 s) and prune blob delete
  job_id uuid null)               -- job being worked on; null when idle
```
Worker state (`workerState`): `offline` if seen_at is null or ≥ 45 s old; `this` if job_id = this job; `busy` if
job_id is another job (with `ahead` = queued/waiting jobs created earlier); else `idle` (about to claim).

## Validation (API)
- `source='youtube'`: `url` host is `youtube.com`, `www.youtube.com`, `m.youtube.com` or `youtu.be`.
- 1-20 matches per job; `match` unique per job; `teams` 4 ints ≥ 0.
- taps: 1-4 entries, distinct slots, `0 ≤ x < width`, `0 ≤ y < height` of the camera frame.
- Start requires: camera calib saved, and every match has taps (or `fewer`: taps may be < 4).

## State transitions (vision_job.status)
| From | To | By |
|---|---|---|
| — | uploading (upload) / queued (youtube) | browser `POST /api/jobs` |
| uploading | queued | browser `POST /api/jobs/[id]/uploaded` |
| queued | fetching | worker claim |
| fetching | needs-input | worker, after frames posted |
| fetching | failed | worker, download error |
| needs-input | processing | browser `POST /api/jobs/[id]/start` |
| processing | done / failed | worker (done if ≥ 1 match done) |
| failed | queued | browser Retry (`POST /api/jobs/[id]/retry`; matches reset to pending) |

## Prune
After each sync: `select event, match, video_url from vision_match where video_url is not null and not pinned
order by updated_at desc offset 25` → `blob del`, then `video_url = null`.
