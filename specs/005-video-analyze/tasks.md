---
description: "Task list for analyzing YouTube and uploaded match video"
---

# Tasks: Analyze YouTube and uploaded match video

**Input**: `specs/005-video-analyze/` (spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: one runnable check per non-trivial logic piece: `tests/test_worker.py` (tap binding, prune pick),
`web/tests/jobs.test.ts` (validators). Paths relative to repo root.

## Phase 1: Setup

- [ ] T001 Add `@vercel/blob@2.9.0` to `web/package.json` (installed during research; pin exact version)
- [ ] T002 Schema in `db/schema.sql`: `vision_job`, `vision_job_match`, `vision_match.video_url` + `pinned`, per data-model.md (`vision_job.status`, `vision_job_match.match`, `.teams`, `.taps`, `.status` checks); verify idempotent on a local Postgres (run twice)
- [ ] T003 [P] `web/scripts/blob.mjs` `put <file> <pathname>` (multipart, public, random suffix) and `del <url>...` (research R1)

## Phase 2: Foundation (blocks all stories)

- [ ] T004 [P] Failing `tests/test_worker.py`: a match whose processing raises `SystemExit` fails only that match; `robots.assign_taps` (nearest box at t ≤ 1 s, 40 px grow, one track per slot, unmatched) and `worker.pick_prune` (keep newest 25 unpinned + pinned)
- [ ] T005 `robots.assign_taps` in `kscout/robots.py` until T004's tap tests pass (research R5)
- [ ] T006 `process.run(..., taps=None)` in `kscout/process.py`: taps → `initial`, **always overwrite** `assign.json` when taps are given (never reuse a stale one), `tap_unmatched` flags; `--taps` in `kscout/__main__.py`
- [ ] T007 [P] Failing `web/tests/jobs.test.ts`: `parseJob` (data-model.md `vision_job.source`, `.url` YouTube hosts, `vision_job_match.match`, `.start_s`, `.teams`, 1-20 matches), `parseTaps` (`vision_job_match.taps`), `isBlobUrl`, `isOffline`
- [ ] T008 `web/lib/jobs.ts` until T007 passes
- [ ] T009 Job queries in `web/lib/db.ts` (list/get/create/update, team-scoped per contracts/api.md)

## Phase 3: US1 YouTube single match end-to-end (P1) 🎯 MVP

**Independent test**: quickstart step 1.

- [ ] T010 [US1] `kscout/video.py` `fetch_section(url, start_s, out)` (research R4)
- [ ] T011 [US1] `kscout/worker.py`: claim (R7), heartbeat thread, fetch phase (section → `video.cut` → camera frame via `db.put_frame` → `assign_jpeg`), process phase (`process.run` with taps; per-match isolation catches `(Exception, SystemExit)` because reused code raises `SystemExit`), `db.sync(path)` of that match only, then 480p encode + `blob.mjs put` + `update vision_match set video_url` (skipped with a log line when `BLOB_READ_WRITE_TOKEN` is unset); heartbeat on its own connection; `kscout worker [--once] [--poll]` in `kscout/__main__.py`
- [ ] T012 [US1] `kscout/db.py` `sync(path=None)`: one file when given; upsert never touches `vision_match.video_url` / `.pinned` (data-model.md)
- [ ] T012a [US1] **Checkpoint**: hand-insert a job for home401 (YouTube R7aMMV7TSXI, static) into a local Postgres, `kscout worker --once`, check t=0 lands on AUTO start, taps bind, stats sync — before any UI work
- [ ] T013 [P] [US1] `web/app/api/jobs/route.ts` (GET list, POST create) and `web/app/api/jobs/[id]/route.ts` (GET)
- [ ] T014 [P] [US1] `web/app/api/jobs/[id]/frame/[match]/route.ts`, `.../taps/route.ts`, `.../start/route.ts`, `.../retry/route.ts`
- [ ] T015 [US1] `web/components/app/Recorder.tsx`: URL input, `MarkMatches` (YouTube IFrame API, Mark AUTO start, match picker from schedule filling teams), submit → `/record/[id]`; Recent uploads from `GET /api/jobs` (drop `RUNS` fixture usage)
- [ ] T016 [US1] `web/components/Calibrator.tsx` `onSaved` prop; `web/components/app/JobView.tsx` stepper (poll 3 s, offline banner, Calibrator, TapRobots with R1→B2 chips + undo + "fewer robots", Start, Retry, Done links) and `web/app/(app)/record/[job]/page.tsx`
- [ ] T017 [US1] Match Review: `web/app/(legacy)/m/[event]/[match]/page.tsx` + `web/components/MatchReview.tsx` fall back to `vision_match.video_url` (column, via `getMatch`)

## Phase 4: US2 Upload a file (P2)

**Independent test**: quickstart step 2.

- [ ] T018 [US2] `web/app/api/upload/route.ts` (`handleUpload`, research R2) and `web/app/api/jobs/[id]/uploaded/route.ts`
- [ ] T019 [US2] Recorder: file pick (≤ 900 MB, `video/*`), local `<video>` marking, create job (uploading) then `upload()` with progress, then `/uploaded`
- [ ] T020 [US2] Worker: upload source → download blob URL to `data/videos/job-<id8>.mp4`, `blob.mjs del`, then the same cut path

## Phase 5: US3 Several matches from one stream (P3)

**Independent test**: quickstart step 3.

- [ ] T021 [US3] Recorder marks list: multiple rows, delete, distinct match check; JobView TapRobots one card per match; verify worker per-match loop and job done/failed rule (data-model.md state table)

## Phase 6: US4 Pin and prune (P4)

**Independent test**: quickstart step 4.

- [ ] T022 [US4] `worker.pick_prune` until T004's prune test passes; run after each sync (`blob.mjs del`, `video_url = null`)
- [ ] T023 [US4] `web/app/api/vision/[event]/[match]/pin/route.ts` and Pin toggle + "video pruned" note in `web/components/MatchReview.tsx` (data-model.md `vision_match.pinned`)

## Phase 7: Polish

- [ ] T024 Record copy ("unlisted links"), README worker + Blob setup section, `.env.example` `BLOB_READ_WRITE_TOKEN`
- [ ] T025 `uv run pytest`; `cd web && npm test && npm run typecheck && npx next build`
- [ ] T026 End-to-end through the web UI on home401 (static; pipeline pass/fail), then one Berkeley match (handheld; model test only), screenshots of the job page and Match Review

## Dependencies

Setup → Foundation → US1 → (US2, US3, US4 independent of each other) → Polish.
Parallel: T003 ∥ T004 ∥ T007; T013 ∥ T014; US2/US3/US4 after US1.

## Implementation strategy

MVP = US1 (a YouTube match end to end) — enough to start real video tests. Then US2 for event-day phones, US4 before
storage fills, US3 when we bulk-test streams.
