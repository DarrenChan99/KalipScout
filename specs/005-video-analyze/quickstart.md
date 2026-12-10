# Quickstart: 005-video-analyze

## One time
1. Vercel → Project → Storage → Create → **Blob** → connect to all environments (adds `BLOB_READ_WRITE_TOKEN`).
2. `cd web && npx vercel env pull .env.local && grep BLOB_READ_WRITE_TOKEN .env.local >> ../.env`
3. `uv run kscout migrate` (new tables; the Vercel build also runs it).

## Run
```sh
uv run kscout worker                 # Mac, leave running
(cd web && npm run dev)              # http://localhost:3100/record  (or the live site)
```

## Validate
1. **US1**: Record → paste a Berkeley match URL → scrub to the AUTO start → Mark → pick the Q-number → Submit.
   Job page goes Queued → Fetching → Needs input. Calibrate (corners + hives), tap 4 robots, Start.
   Expect Done in a few minutes; the Match Review link shows stats and the video with boxes.
2. **US2**: Choose a phone clip (< 900 MB) → mark → Submit; progress bar → Queued; after fetch the upload blob is gone
   (Vercel → Storage → Blob shows only `videos/…`).
3. **US3**: one stream, 3 marks → 3 matches Done.
4. **US4**: Pin a match; with > 25 unpinned videos the oldest loses its video, the pinned one keeps it.
5. Stop the worker mid-job → page shows "Mac worker offline" within ~2 min; restart → resumes.

## Tests
```sh
uv run pytest
cd web && npm test && npm run typecheck && npx next build
```

## Validate US5 (waiting feedback)
Prereq: `uv run kscout migrate`, then restart `uv run kscout worker`.
1. Stop the worker, submit a job → orb + "The Mac worker isn't running" within one poll (≤ 45 s), with last-seen time.
2. Start the worker → "Mac worker connected" → "Downloading Q12 match window" → "Cutting Q12" → Calibrate.
3. Start analysis → "Q12 · Tracking robots" with a moving % bar → "Syncing stats" → "Encoding video" → Results.
4. Second job queued during step 3 → "Mac is busy with another job · 1 ahead".
5. Upload a file → labeled bar "Uploading video · N% · x / y MB".
