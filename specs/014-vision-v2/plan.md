# Implementation Plan: Vision v2

**Branch**: `014-vision-v2` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)

## Summary

Split the pipeline into a GPU pass that saves tracks once and a CPU pass that turns tracks into scouting data. Locate the camera in 3D on every frame from known field geometry, so handheld video, hive openings and robot positions all use one model. Build the benchmark before changing anything, and choose each method by its score there.

## Technical Context

**Language/Version**: Python 3 (existing `kscout` package), TypeScript/Next.js (existing `web`)
**Primary Dependencies**: Already installed: ultralytics, OpenCV (with ArUco/AprilTag), NumPy, yt-dlp, ffmpeg. New ones only if the benchmark shows a need.
**Storage**: Neon Postgres and Vercel Blob as today. Tracks and videos stay in local files.
**Testing**: pytest, vitest, and the benchmark
**Target Platform**: Colab T4 for training and batch analysis; Mac or CUDA worker for normal use
**Performance Goals**: under 10 minutes per match
**Constraints**: quiet Mac, free Colab, no paid services, no human labels, no deploy
**Scale/Scope**: about 70 match-length videos found so far, 26 with official results on disk

## Constitution Check

The constitution is an unfilled template, so it sets no gates. The user's own rules apply: no tautological tests, smallest change that works.

## Pipeline

1. **Ingest**: download or upload, find match starts from the timer graphic, the buzzer or first robot motion.
2. **Camera**: per-frame camera pose from field and hive points, linked between frames by background motion.
3. **Detect** (GPU): robots at about 10 Hz; balls on every frame, using full-resolution crops near hives and robots.
4. **Tracks file**: everything above is saved. Later steps never open the video.
5. **Events** (CPU): hive state and tips, ball entries, shooter, leave, park.
6. **Scouting data** (CPU): paths, cycles, repeated spots.
7. **Review**: replay with the running count and a list of doubtful moments. Corrections re-run steps 5 and 6 only.

## Project Structure

```text
kscout/
├── camera.py     # NEW field geometry and camera pose
├── tracks.py     # NEW read/write the tracks file
├── detect.py     # NEW GPU pass, split out of process.py
├── scoring.py    # NEW tracks to events (reuses shots.py arcs where they hold up)
├── patterns.py   # NEW paths to cycles and spots
├── bench.py      # NEW benchmark against official results and checked clips
└── process.py    # keeps its output format; calls the modules above
bench/            # official results, checked clips, results history
colab/            # scripts run in Colab sessions
web/app/(app)/vision/   # Vision section
```

`out/<event>/<match>.json` keeps schema 1 and gains optional fields, so existing screens and `kscout sync` keep working.

## Order and gates

| Phase | Done when |
|---|---|
| 1. Benchmark | The current pipeline has a recorded score |
| 2. Camera | Field outline error is measured on held-back frames, fixed and handheld |
| 3. Tips, leave, park | Scored against official results |
| 4. Detection and training | A new model beats round3 on held-back videos |
| 5. Balls scored and shooter | Scored against checked clips |
| 6. Paths and patterns | Built on tracks that pass phase 2 |
| 7. Vision screen, uploads | Link to checked replay works locally |

If time runs out, later phases stay undone and are reported as such.
