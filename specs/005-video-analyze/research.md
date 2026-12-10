# Research: 005-video-analyze

## R1. Blob calls from the Python worker
- **Decision**: the worker shells out to `node web/scripts/blob.mjs put <file> <pathname>` / `del <url>`, which uses
  `@vercel/blob` 2.9 (`put` with `multipart: true`, `del`). Token: `BLOB_READ_WRITE_TOKEN` from `vercel env pull`.
- **Rationale**: the SDK speaks API version 13 with store-id, retry and multipart headers (read in
  `node_modules/@vercel/blob/dist/chunk-*.js`). Re-implementing that in Python is fragile; Node is already on the Mac.
- **Alternatives**: raw REST from Python (undocumented header contract); boto3 + R2 now (new account before Saturday).
- **R2 later**: rewrite `blob.mjs` (S3 client) and `web/app/api/upload/route.ts`; nothing else touches storage.

## R2. Browser uploads
- **Decision**: `upload()` from `@vercel/blob/client` with `multipart: true`, `onUploadProgress`, `handleUploadUrl:
  /api/upload`. The route runs `handleUpload` and, in `onBeforeGenerateToken`, checks `requireMember`, that the job in
  `clientPayload` belongs to the team and is `uploading`, and returns `allowedContentTypes: ['video/*']`,
  `maximumSizeInBytes: 900 MB`, `addRandomSuffix: true`.
- **Completion**: `onUploadCompleted` does not fire on localhost, so the browser calls `POST /api/jobs/[id]/uploaded
  {url}` after `upload()` resolves; that sets `url` and `status = queued`.

## R3. Video access
- **Decision**: `access: 'public'` with random suffixes (unguessable, unlisted). Uploads live minutes; 480p videos are
  pruned. Record copy changes from "private" to "unlisted links".
- **Alternatives**: `private` access + a streaming proxy route: Range/seek through a function and double transfer
  against the 10 GB/month cap. Revisit with R2 (signed URLs).

## R4. YouTube section download
- **Decision**: yt-dlp `download_ranges=download_range_func(None, [(s-10, s+170)])`, `force_keyframes_at_cuts=True`,
  same format opts as `video.fetch`, one download per marked match, then `video.cut` with `start = 10 s` into the piece.
- **Rationale**: force-keyframes makes the piece start exactly at `s-10`, so `cut`'s timing (t=0 at AUTO start)
  holds. The 10 s pad absorbs a slightly early/late mark; pad = min(10, s). Cut with the source fps (30 for YouTube 30 fps).

## R5. Robot taps
- **Decision**: tap frame = cut file at `video_offset_s` (match t=0), robots stationary. `process.run(..., taps=[{slot,x,y}])`
  builds `initial` = for each tap, the track whose box at its first sample with t ≤ 1 s has the nearest centre, if the
  tap is inside the box grown by 40 px; one track per slot. Unmatched → `tap_unmatched` flag.
  Written to `<match>.assign.json` like the click UI (always overwritten when taps are given), so `kscout swap` keeps working.
- Tap coordinates are converted from displayed px to the frame's natural px in the browser before saving.

## R6. Overlay on a 480p copy
- Match Review scales from `data.width/height` to the element size and maps time via `video_offset_s`, so a
  `scale=-2:480` copy of the cut file (same timeline) needs no overlay change. Encode: libx264 crf 28, veryfast,
  `+faststart`, no audio → ~15-25 MB per match.

## R7. Job claiming
- `update vision_job set status='fetching', worker_at=now() where id = (select id from vision_job where status='queued'
  order by created_at for update skip locked limit 1) returning *`; same for `processing` jobs whose `worker_at` is
  null or stale (> 2 min), which also covers resume after a crash.

## R8. Worker error handling
- Reused code (`process.run`, `calib.load`, `video.grab_frame`, `db._need`) raises `SystemExit`; the worker catches
  `(Exception, SystemExit)` per step so one bad match can't kill the loop.

## R9. Waiting feedback (US5)
- **Decision**: `thinking-orbs@0.3.2` `<ThinkingOrb>` (canvas, zero deps, React ≥ 18, `theme="dark"` pinned — the app
  is dark-only). Its built-in `prefers-reduced-motion` static frame and offscreen pause cover accessibility/perf.
  States: `connecting` (waiting for worker), `searching` (download/cut), `working` (analyze), `composing` (encode/upload).
- **Progress**: `vision_job.stage` text + `progress` 0-1/null, written by a `worker.step()` that swallows errors.
  `process.run(on_progress=)` callback every ~2 s from the frame loop; `urlretrieve(reporthook=)` for upload downloads;
  yt-dlp sections, sync, ffmpeg and blob put are indeterminate (null).
- **Worker presence**: one-row `vision_worker(seen_at, job_id)` updated each poll and heartbeat; online = seen < 45 s
  (prune can delay a poll). Pure `workerState()` in `web/lib/jobs.ts`.
- **Alternatives**: hand-rolled CSS orb (user chose the library); SSE push (3 s polling is enough).
