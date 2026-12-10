---
description: "Task list for analyzing YouTube and uploaded match video"
---

# Tasks: Analyze YouTube and uploaded match video

**Input**: `specs/005-video-analyze/` (spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: one runnable check per non-trivial logic piece: `tests/test_worker.py` (tap binding, prune pick),
`web/tests/jobs.test.ts` (validators). Paths relative to repo root.

## Phase 1: Setup

- [X] T001 Add `@vercel/blob@2.9.0` to `web/package.json` (installed during research; pin exact version)
- [X] T002 Schema in `db/schema.sql`: `vision_job`, `vision_job_match`, `vision_match.video_url` + `pinned`, per data-model.md (`vision_job.status`, `vision_job_match.match`, `.teams`, `.taps`, `.status` checks); verify idempotent on a local Postgres (run twice)
- [X] T003 [P] `web/scripts/blob.mjs` `put <file> <pathname>` (multipart, public, random suffix) and `del <url>...` (research R1)

## Phase 2: Foundation (blocks all stories)

- [X] T004 [P] Failing `tests/test_worker.py`: a match whose processing raises `SystemExit` fails only that match; `robots.assign_taps` (nearest box at t ≤ 1 s, 40 px grow, one track per slot, unmatched) and `worker.pick_prune` (keep newest 25 unpinned + pinned)
- [X] T005 `robots.assign_taps` in `kscout/robots.py` until T004's tap tests pass (research R5)
- [X] T006 `process.run(..., taps=None)` in `kscout/process.py`: taps → `initial`, **always overwrite** `assign.json` when taps are given (never reuse a stale one), `tap_unmatched` flags; `--taps` in `kscout/__main__.py`
- [X] T007 [P] Failing `web/tests/jobs.test.ts`: `parseJob` (data-model.md `vision_job.source`, `.url` YouTube hosts, `vision_job_match.match`, `.start_s`, `.teams`, 1-20 matches), `parseTaps` (`vision_job_match.taps`), `isBlobUrl`, `isOffline`
- [X] T008 `web/lib/jobs.ts` until T007 passes
- [X] T009 Job queries in `web/lib/db.ts` (list/get/create/update, team-scoped per contracts/api.md)

## Phase 3: US1 YouTube single match end-to-end (P1) 🎯 MVP

**Independent test**: quickstart step 1.

- [X] T010 [US1] `kscout/video.py` `fetch_section(url, start_s, out)` (research R4)
- [X] T011 [US1] `kscout/worker.py`: claim (R7), heartbeat thread, fetch phase (section → `video.cut` → camera frame via `db.put_frame` → `assign_jpeg`), process phase (`process.run` with taps; per-match isolation catches `(Exception, SystemExit)` because reused code raises `SystemExit`), `db.sync(path)` of that match only, then 480p encode + `blob.mjs put` + `update vision_match set video_url` (skipped with a log line when `BLOB_READ_WRITE_TOKEN` is unset); heartbeat on its own connection; `kscout worker [--once] [--poll]` in `kscout/__main__.py`
- [X] T012 [US1] `kscout/db.py` `sync(path=None)`: one file when given; upsert never touches `vision_match.video_url` / `.pinned` (data-model.md)
- [X] T012a [US1] **Checkpoint**: hand-insert a job for home401 (YouTube R7aMMV7TSXI, static) into a local Postgres, `kscout worker --once`, check t=0 lands on AUTO start, taps bind, stats sync — before any UI work
- [X] T013 [P] [US1] `web/app/api/jobs/route.ts` (GET list, POST create) and `web/app/api/jobs/[id]/route.ts` (GET)
- [X] T014 [P] [US1] `web/app/api/jobs/[id]/frame/[match]/route.ts`, `.../taps/route.ts`, `.../start/route.ts`, `.../retry/route.ts`
- [X] T015 [US1] `web/components/app/Recorder.tsx`: URL input, `MarkMatches` (YouTube IFrame API, Mark AUTO start, match picker from schedule filling teams), submit → `/record/[id]`; Recent uploads from `GET /api/jobs` (drop `RUNS` fixture usage)
- [X] T016 [US1] `web/components/Calibrator.tsx` `onSaved` prop; `web/components/app/JobView.tsx` stepper (poll 3 s, offline banner, Calibrator, TapRobots with R1→B2 chips + undo + "fewer robots", Start, Retry, Done links) and `web/app/(app)/record/[job]/page.tsx`
- [X] T017 [US1] Match Review: `web/app/(legacy)/m/[event]/[match]/page.tsx` + `web/components/MatchReview.tsx` fall back to `vision_match.video_url` (column, via `getMatch`)

## Phase 4: US2 Upload a file (P2)

**Independent test**: quickstart step 2.

- [X] T018 [US2] `web/app/api/upload/route.ts` (`handleUpload`, research R2) and `web/app/api/jobs/[id]/uploaded/route.ts`
- [X] T019 [US2] Recorder: file pick (≤ 900 MB, `video/*`), local `<video>` marking, create job (uploading) then `upload()` with progress, then `/uploaded`
- [X] T020 [US2] Worker: upload source → download blob URL to `data/videos/job-<id8>.mp4`, `blob.mjs del`, then the same cut path

## Phase 5: US3 Several matches from one stream (P3)

**Independent test**: quickstart step 3.

- [X] T021 [US3] Recorder marks list: multiple rows, delete, distinct match check; JobView TapRobots one card per match; verify worker per-match loop and job done/failed rule (data-model.md state table)

## Phase 6: US4 Pin and prune (P4)

**Independent test**: quickstart step 4.

- [X] T022 [US4] `worker.pick_prune` until T004's prune test passes; run after each sync (`blob.mjs del`, `video_url = null`)
- [X] T023 [US4] `web/app/api/vision/[event]/[match]/pin/route.ts` and Pin toggle + "video pruned" note in `web/components/MatchReview.tsx` (data-model.md `vision_match.pinned`)

## Phase 7: Polish

- [X] T024 Record copy ("unlisted links"), README worker + Blob setup section, `.env.example` `BLOB_READ_WRITE_TOKEN`
- [X] T025 `uv run pytest`; `cd web && npm test && npm run typecheck && npx next build`
- [ ] T026 End-to-end through the web UI on home401 (static; pipeline pass/fail), then one Berkeley match (handheld; model test only), screenshots of the job page and Match Review

## Phase 8: US5 See what the Mac is doing (P1, added 2026-12-09)

**Goal**: no waiting screen leaves the member in the dark. **Independent test**: quickstart "Validate US5".

- [X] T027 Add `vision_job.stage`, `vision_job.progress` and the one-row `vision_worker` table in `db/schema.sql` (data-model.md `vision_job.stage`, `vision_job.progress`, `vision_worker.seen_at`, `vision_worker.job_id`)
- [X] T028 [P] [US5] Test-first `workerState()` cases (offline/never, busy + ahead, this, idle, 45 s edge) in `web/tests/jobs.test.ts`, then implement it in `web/lib/jobs.ts`
- [X] T029 [P] [US5] `run(..., on_progress=None)` called every ~2 s with the match fraction in `kscout/process.py`
- [X] T030 [US5] In `kscout/worker.py`: `step()` (never raises) + `seen()`; stages for upload download (reporthook %), per-match download/cut/frame, tracking (on_progress), sync, encode, blob put; clear stage/progress on needs-input/done/failed; `seen()` in poll loop, `Beat` and `prune`; pure stage helper test in `tests/test_worker.py`
- [X] T031 [US5] `getJob` returns `stage`, `progress`, worker row + `ahead`; `startJob`/`retryJob`/`markUploaded` null stage/progress in `web/lib/db.ts`; API adds `worker` via `workerState()` in `web/app/api/jobs/[id]/route.ts` (contracts/api.md)
- [X] T032 [US5] `WorkingPanel` (ThinkingOrb 64 + step + optional bar) in `web/components/app/Working.tsx`; `npm install thinking-orbs@0.3.2` in `web/`
- [X] T033 [US5] Use `WorkingPanel` for queued/fetching/processing in `web/components/app/JobView.tsx`; labeled upload bar and 20 px orb in active `StatusPill` in `web/components/app/Recorder.tsx`
- [ ] T034 [US5] `uv run pytest`; `cd web && npm test && npm run typecheck && npx next build`; `uv run kscout migrate`; walk quickstart US5 in the browser

## Dependencies

Setup → Foundation → US1 → (US2, US3, US4 independent of each other) → Polish. US5: T027 → (T028 ∥ T029) → T030 → T031 → T032 → T033 → T034.
Parallel: T003 ∥ T004 ∥ T007; T013 ∥ T014; US2/US3/US4 after US1.

## Implementation strategy

MVP = US1 (a YouTube match end to end) — enough to start real video tests. Then US2 for event-day phones, US4 before
storage fills, US3 when we bulk-test streams.
