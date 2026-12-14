# Kalipso Scout — vision

Video → per-robot stats for BIOBUZZ (leave, park, balls launched/scored, hive tips) → Postgres → web dashboard.
All CLI commands run from the repo root as `uv run kscout <cmd>` (shown below as `kscout <cmd>`) (`--help` on any command).

## Setup (once)

```bash
uv sync                          # Python deps (ultralytics, opencv, yt-dlp, psycopg)
brew install ffmpeg deno         # deno: lets yt-dlp get >360p from YouTube
cp .env.example .env             # set DATABASE_URL
(cd web && npm ci && cp ../.env.example .env.local)   # set DATABASE_URL + KSCOUT_ROOT
uv run kscout migrate  # create tables (idempotent)
```

## 1. Train the ball/robot detector (before the event)

```bash
kscout fetch <youtube-url>                                   # -> data/videos/
kscout cut data/videos/<file> --start 00:12:34 --event demo --match Q1   # start = AUTO start
kscout sample data/matches/*/*.mp4 --n 400                   # -> data/frames/
kscout prelabel                                              # YOLO-World guesses -> data/prelabel.json
```

Label Studio (`uv sync --group label`, run with
`LABEL_STUDIO_LOCAL_FILES_SERVING_ENABLED=true LABEL_STUDIO_LOCAL_FILES_DOCUMENT_ROOT=$PWD/data uv run label-studio`):
new project → rectangle labels `robot pollen red_nectar blue_nectar` → add local-files storage at `$PWD/data/frames` →
import `data/prelabel.json` → fix boxes → export **YOLO**, unzip to `data/export1/`.

```bash
kscout dataset data/export1 --map robot=robot,pollen=pollen,red_nectar=red_nectar,blue_nectar=blue_nectar
kscout train                                                 # -> models/kscout.pt (M1: ~1-2 h at 80 epochs)
```

Without `models/kscout.pt` the pipeline falls back to colour+motion ball detection.

## 2. Event day (scouting laptop)

```bash
kscout frame data/matches/<event>/Q1.mp4 --camera stands-left   # then calibrate it at /calibrate
kscout process data/matches/<event>/Q12.mp4 --camera stands-left --teams 1234,5678,9012,3456
#   first run opens a window: click each robot, press 1-4 (R1 R2 B1 B2), Enter
kscout sync                                                   # out/**.json -> DB
(cd web && npm run dev)                                       # http://localhost:3100, video plays here
kscout score out/<event>/Q12.json gt/Q12.json                 # optional: accuracy vs hand count
```

## 2b. Analyze from the web (Record page)

Paste a YouTube link or choose a video on **Record**, mark each match's AUTO start, then the Mac does the rest:

```bash
uv run kscout worker      # leave running on the Mac: downloads, cuts, processes, syncs, uploads a 480p video
```

The job page asks for calibration (once per video) and a tap on each robot at match start, then shows the results.
While it waits, the job page shows what the worker is doing (step + %), or that it's busy with another job, or not
running (no poll for 45 s). The worker applies `db/schema.sql` on start.

**Worker on another computer** (Mac or Linux; Apple Silicon/CUDA makes analysis much faster):

```bash
git clone https://github.com/DarrenChan99/KalipScout.git && cd KalipScout
uv sync && brew install ffmpeg deno && (cd web && npm install)   # node + @vercel/blob for video uploads
mkdir -p models && cp /path/from/old/mac/round3.pt models/        # weights are gitignored; newest *.pt wins
printf 'DATABASE_URL=...\nBLOB_READ_WRITE_TOKEN=...\n' > .env    # same values as the Mac's .env
uv run kscout worker                                              # run from the repo root
```

Two workers can run at once (jobs are claimed with `skip locked`), but the job page's "busy / on it" line tracks one.

One-time storage setup (Vercel Hobby Blob, free, capped at 1 GB, never billed):
Vercel → Project → **Storage → Create → Blob** → connect to all environments, then
`cd web && npx vercel env pull .env.local && grep BLOB_READ_WRITE_TOKEN .env.local >> ../.env`.
Uploads are deleted from Blob as soon as the Mac has them; the worker keeps 480p copies of the newest 25 matches plus
pinned ones (Pin in Match Review). Without the token, YouTube jobs still produce stats, just no web video.

## 2c. Practice runs (Team → Practice, `/space/practice`)

Time your own robot's practice: Full / Auto / Teleop runs play the match sounds (`web/public/sounds/match.mp3`) after
a 3-2-1, Free runs are a stopwatch. Tap MADE or MISSED per ball (laptop: ↑/M, ↓/X, T tip, Z undo, Space pause); the
hive tips itself at 8 made. Each run is saved on Stop as a `practice` scouting entry, synced to your team only and
never mixed into event stats. The run page shows volleys, tip-to-tip cycles and spread against your previous runs.
Logic and its tests: `web/scout/lib/practice.ts`, `web/tests/practice.test.ts`.

## 3. Web on Vercel + Neon (one-time, ~5 min, all in the browser)

1. vercel.com → **Add New → Project** → import `DarrenChan99/KalipScout`.
   Set **Root Directory = `web`** (framework auto-detects Next.js). Don't deploy yet.
2. Project → **Storage → Create Database → Neon** (free) → connect to all environments.
   This injects `DATABASE_URL` (pooled) automatically.
3. Project → **Settings → Environment Variables** → add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `TEAM_CREATORS`
   (Google sign-in; step-by-step setup in [`docs/google-sign-in.md`](docs/google-sign-in.md)).
   Do **not** set `KSCOUT_ROOT`: Vercel has no video files, so Match Review shows data without video.
4. **Deploy.** The build runs `scripts/migrate.mjs`, which creates the tables (idempotent, every deploy).
   Pushes to `main` redeploy production; other branches get preview URLs.

Point the laptop CLI at the same DB so `kscout sync` / the Calibration frame upload land there:

```bash
cd web && npx vercel link && npx vercel env pull .env.local   # copies DATABASE_URL down
grep DATABASE_URL .env.local >> ../.env                        # kscout CLI reads repo-root .env
```

## Scouting app (`scout/`)

`scout/` holds KalipScout's phone scouting app (Vite + React): EPA rankings from FTCScout, match and pit scouting forms,
match assignments, picklist, and Firebase team sync. See [scout/README.md](scout/README.md) and
[scout/SYNC-SETUP.md](scout/SYNC-SETUP.md). On Vercel it deploys as its own project with **Root Directory = `scout`**.
