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
`uv run LABEL_STUDIO_LOCAL_FILES_SERVING_ENABLED=true LABEL_STUDIO_LOCAL_FILES_DOCUMENT_ROOT=$PWD/data label-studio`):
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
(cd web && npm run dev)                                       # http://localhost:3000, video plays here
kscout score out/<event>/Q12.json gt/Q12.json                 # optional: accuracy vs hand count
```

## 3. Web on Vercel

Project root `web/`. Env vars: `DATABASE_URL` (Neon pooled string), `SITE_PASSWORD` (basic auth, any username).
Do **not** set `KSCOUT_ROOT` there: Vercel has no video files, so Match Review shows data without video.

```bash
cd web && npx vercel link && npx vercel env add DATABASE_URL && npx vercel env add SITE_PASSWORD && npx vercel --prod
```
