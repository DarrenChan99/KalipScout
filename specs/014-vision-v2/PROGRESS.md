# Progress: vision v2

## House rules for whoever continues this
- Stop if `~/.kalipscout-guard/STOP` exists. The watchdog (`~/.kalipscout-guard/guard.sh`, log beside it) ends everything at 9:30 AM on 2026-12-25.
- GPU work: Colab only, sessions named `kv2-a` / `kv2-b`. Set SSL_CERT_FILE to the colab tool's certifi bundle or `colab exec` fails.
- Local jobs: prefix with `~/.kalipscout-guard/quiet`, one heavy job at a time. The user asked for a quiet, cool, energy-efficient Mac.
- No deploy, no merge, no production DB writes, no sign-ups. Main's uncommitted changes stay untouched.
- Held back from training: Berkeley Q17, Q18, P1, plus the test videos listed in the benchmark once it exists.

## Facts checked on 2026-12-25
- FTCScout has official tips, leave and park for all 26 Berkeley matches: `bench/USCANOBEQ.json`.
- Points (manual TU15, Table 10-2): tip 20, ball left in the up cell at the end 2, leave 3, park 5. `game.POINTS` (pollen 2.5, nectar 5) is not from the manual.
- Cell opening 20 x 14 in, 12 in deep. Hive pivot axis 43.95 in above the tiles. Pollen 2.8 in, nectar 3.6 in across.
- Each cell has 4 AprilTags (36h11, 3.25 in, ids 30-45). 3D positions for both hive states: `~/Downloads/biobuzz_*.fmap`. The full 3D camera pose may be solvable from tags, field corners and hive corners.
- Berkeley videos: 1080p30, handheld. Shanghai: 720p25. Current models: round3 beats round4 (mAP50-95 0.799 vs 0.730 on 35 images).

## Log
- 02:45 Colab T4 works and can download from YouTube itself (some videos fail with HTTP 403). 64 videos are in `/content/yt` on `kv2-a`; gone if the session ends. Use the Mac's `-hwaccel videotoolbox` for local decoding, never software decoding.
- 02:49 Match start from sound: correlate the audio with `web/public/sounds/match.mp3`; start = offset + 4.1 s. Agrees with the scoreboard clock within about 1 s on Q4, Q13, Q17, Q18, P1. Clear peak on 24 of 26 Berkeley videos (not Q1, Q16) and most internet videos.
- **The old starts in `data/testset.json` are wrong**: Q17 is -3.0 s, not 5.6; P1 is 5.0, not 9.9; Q18 is 1.5, not 0.7. Results scored with them are not valid.
- 02:53 `kscout/camera.py`: 3D camera from hand-picked points on one Q17 frame, 8.2 px RMS at 1920 px wide. Overlay checked by eye against field corners, frame feet and all four cells. One frame only so far.
- Hives can be caught mid-tip (Q17 at 13-15 s of video), so never assume +/-30 degrees on every frame.
- 02:58 `camera.refine` snaps the pose onto hive edges and flower posts and reads the hive state. From ONE hand-solved frame (Q17), 11 of 12 test frames across 9 Berkeley matches line up by eye. Q4 fails (blue read the wrong way round).
- 03:00 `field_track.py` + `bench.py`: tip counts for 24 Berkeley matches running on `kv2-a` (`/content/tips.jsonl`, tracks in `/content/ft/`). Q1 and Q16 have no start time yet.
- 03:06 `camera.locate` finds the field with no reference frame, about 6 s per frame on the Mac. By eye on one frame from each of 9 venues: 6 on or close, 3 wrong (R7aMMV7TSXI side view, NnJI7Oynnr8 off by one hive, EFLYcMxrTOM zoomed in). First version collapsed onto tiny patches in 7 of 9; `agreement()` fixed that. Next: try several frames per video, keep the best.
- About 25 of the internet videos show the official overlay with clock and live tip counts (the number beside the hive icon). That is free truth for tips at venues outside Berkeley.
- First tip run: P2, P3, P3tb failed with "field not found" because the view differs too much from the Q17 frame. `find_anchor` now falls back to `locate`.
