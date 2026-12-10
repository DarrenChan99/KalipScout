# Implementation Plan: Analyze YouTube and uploaded match video

**Branch**: `005-video-analyze` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

## Summary

The Record page takes a YouTube URL or a file, the member marks AUTO starts against the FIRST schedule, and a job lands
in Neon. `kscout worker` on the Mac claims it, downloads only the match windows (or the upload, then deletes the blob),
cuts them, and posts a calibration frame and per-match t=0 frames. The member calibrates (existing `Calibrator`) and
taps robots; the worker runs `process.run` with tap binding, uploads a 480p copy to Vercel Blob, syncs, and prunes to
the newest 25 unpinned videos. Match Review plays the Blob video under its existing overlay.

## Technical context

- Python 3.12 (`kscout/`, uv), ultralytics/opencv/yt-dlp 2026.12.06/psycopg. Tests: `uv run pytest` (`tests/`).
- Next.js 16.5 App Router (`cacheComponents`), React 19, Tailwind 4, `postgres` client. Tests: `node --test
  tests/*.test.ts` (no `@/` alias, explicit `.ts` imports), `npm run typecheck`.
- New dependency: `@vercel/blob@2.9.0` (web). Storage: Neon (jobs, frames) + Vercel Blob Hobby (videos).
- Constraints: Blob 1 GB storage / ~10 GB transfer per month; Vercel functions can't run the model; deadline Sat 2026-12-12.
- Constitution: `.specify/memory/constitution.md` is the unfilled template → no gates. Project rules followed instead:
  reuse existing code, fewest files, one runnable check per non-trivial logic piece.

## Modules

| File | Role |
| --- | --- |
| `db/schema.sql` | `vision_job`, `vision_job_match`, `vision_match.video_url/pinned` ([data-model.md](data-model.md)). |
| `kscout/robots.py` | `+ assign_taps(tracks, taps)` → `{track_id: slot}`, unmatched slots (R5). Pure, tested. |
| `kscout/process.py` | `run(..., taps=None)`: taps replace `assign_ui`; `tap_unmatched` flags. |
| `kscout/video.py` | `+ fetch_section(url, start_s, out)` (R4). |
| `kscout/worker.py` | Claim/heartbeat/fetch/process/prune loop; SQL in this file (R7). `pick_prune()` pure, tested. |
| `kscout/db.py` | `sync` also writes `video_url` (from match JSON) into `vision_match`. |
| `kscout/__main__.py` | `worker` subcommand; `process --taps`. |
| `web/scripts/blob.mjs` | `put` / `del` via `@vercel/blob` (R1). |
| `web/lib/jobs.ts` | Pure validators (`parseJob`, `parseTaps`, `isYoutube`, `isBlobUrl`, `isOffline`). Tested. |
| `web/lib/db.ts` | Job queries (team-scoped). |
| `web/app/api/jobs/**`, `web/app/api/upload/route.ts`, `web/app/api/vision/[event]/[match]/pin/route.ts` | [contracts/api.md](contracts/api.md). |
| `web/components/app/Recorder.tsx` | Source input (URL / file), `MarkMatches` player + marks, submit, live Recent uploads. |
| `web/components/app/JobView.tsx` | `/record/[job]` stepper: status, offline banner, Calibrator, TapRobots, Start/Retry. |
| `web/app/(app)/record/[job]/page.tsx` | Job page shell. |
| `web/components/Calibrator.tsx` | Accept an `onSaved` callback (to return to the job). |
| `web/app/(legacy)/m/[event]/[match]/page.tsx`, `web/components/MatchReview.tsx` | Fall back to `data.video_url`; Pin toggle; "video pruned" note. |

## Risks

- yt-dlp section downloads with `force_keyframes_at_cuts` re-encode the edges: slower, but timing-exact. Fallback if it
  fails on a stream: download whole and cut (logged).
- Tap binding at t=0 assumes the detector sees robots then; a missed robot → `tap_unmatched` flag, and `bind_tracks`'
  `late_fill` still catches it.
- Production DB: tests run against a local Postgres (`kscout_auth_test` pattern), never `.env`'s Neon URL.
- Deploy: needs the Blob store created in Vercel first (quickstart step 1), or uploads fail; YouTube jobs still work.

## Complexity tracking

None.

## Addendum: waiting feedback (US5, 2026-12-09)

| File | Change |
| --- | --- |
| `db/schema.sql` | `vision_job.stage text`, `vision_job.progress real`; `vision_worker` one-row table ([data-model.md](data-model.md)). |
| `kscout/worker.py` | `step(jid, text, frac)` (never raises); stages at each phase; clears on status change; `seen()` each poll/beat/prune. |
| `kscout/process.py` | `run(..., on_progress=None)` called every ~2 s with the match fraction. |
| `web/lib/jobs.ts` | `+ workerState()` pure; `node --test`. |
| `web/lib/db.ts` | `getJob` also returns `vision_worker` + jobs ahead; `startJob`/`retryJob`/`markUploaded` null stage/progress. |
| `web/components/app/Working.tsx` | `WorkingPanel`: `ThinkingOrb` + step + optional bar (R9). |
| `web/components/app/JobView.tsx`, `Recorder.tsx` | Use `WorkingPanel`; labeled upload bar; inline 20 px orb in active pills. |

Deploy order: `uv run kscout migrate` before restarting the worker (the worker writes the new columns).
