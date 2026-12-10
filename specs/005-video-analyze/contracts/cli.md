# CLI: 005-video-analyze

`kscout worker [--once] [--poll 5]`
- Needs `DATABASE_URL` (repo `.env`) and `BLOB_READ_WRITE_TOKEN` (repo `.env` or env); `node` + `web/node_modules`.
- Loops: claim queued → fetch → needs-input; claim processing → process each pending match → done/failed; prune.
- Heartbeat thread updates `worker_at` every 10 s for the claimed job.
- `--once`: handle at most one claimed job, then exit (tests, Colab-style batch).
- Prints one line per step; errors go to `vision_job.error` / `vision_job_match.error`.

`kscout process ... --taps '[{"slot":"R1","x":..,"y":..}]'` also accepted (same binding as the worker).

`node web/scripts/blob.mjs put <file> <pathname>` → prints the URL; `node web/scripts/blob.mjs del <url>...`.
