# Progress: vision v2

## House rules for whoever continues this
- The overnight run is over (2026-12-25). Nothing is running; the watchdog did not survive the restart.
- Never keep work in `/private/tmp`: a macOS update restarted the Mac at 04:57 and wiped it.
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

## Results, 2026-12-25
Nothing here is merged or deployed.

Run one match: `python -m kscout.run LINK OUT`. Work off the Vision page: `python -m kscout.run --queue web/.vision --cloud`.

| What | Result | Target |
|---|---|---|
| Tips, 25 internet matches with a scoreboard (24 different) | 201 of 201 found, 3 extra (judged real by eye), 47 of 50 hives exact | 90% |
| Tips, 17 Berkeley matches, official | 33 of 34 hives exact; Q07 blue has an auto tip on video that the officials did not record | 90% |
| Tips, 5 livestream matches never used for tuning, official | **7 of 10 hives exact.** Both CAONTOQ1 matches (Q12, Q20) got a wrong camera without a warning | 90% (missed) |
| Balls against eye counts, 5 clips | 67 against 73 (-8%), about 80% matched one for one | within 15% |
| Shooter, 74 balls judged by eye (P4, Q10) | 82%; right 91% of the time when it names one. Tuned on these two matches | 80% |
| Leave / auto park / end park, 4 matches | 12 / 12 / 13 of 16; most misses are robots not seen in Q18 | 90% (missed) |
| Robots followed | 81% of the match on average, worst 47% (Q18) | 85% (missed) |
| Scoreboard team numbers | 20 of 25 videos, none wrong | |
| Time, one match on a Colab T4 | 5 min 51 s | 10 min |

- **Finding the field (all 42 matches rerun on Colab with 21b7941, frames decoded once and kept as JPEG):** no hive that was right became wrong. An earlier note here said key frames had fixed OWhx; that could not be reproduced. The search kept the camera that fitted one picture best (wrong 0.63, right 0.56). Now every candidate is judged and snapped on over 13 pictures along the match (`field_track.Fit`).
- **Colors:** ffmpeg turned the same video into other pixels on each processor. `accurate_rnd+bitexact` in `detect.frames` makes them equal (checked on made-up pictures, Mac arm64 and Colab x86). With colors changed on purpose, 38 searches gave 35 right cameras, 3 times "ask a person" (pmye warm, OWhx and ZF7t cold) and no wrong one. Only the search was run that way, not the whole tracking.
- **Still wrong: hives cut off at the top of the picture.** Model parts outside the picture count for nothing, so the model can slide out of it and still score 0.64 (CAONTOQ1). The limit does not catch this; the check below does when the video has a scoreboard. A fix changes the score and needs all 42 again.
- **"Check the field":** `cuts.doubt` compares Vision's tips with the scoreboard's. The result page and both lists show one line, and the counts get a "≈". The results are kept. Measured on saved tracks, numbers in `bench/CUTS.md`: it fires on both CAONTOQ1 matches and on 2 of the 42 (Bz11dcEFGw8, l5GS25HqDsw; the scorer missed a tip in both). It says nothing for 17 of the 42 (all Berkeley), which have no scoreboard in the picture. A result made before 4645056 has no scoreboard reading either. The lines have not been looked at in a browser.
- **Two detectors:** `--model models/round3.pt models/balls/streak1.pt` keeps round3's robots and streak1's balls. In the test on 7 matches: 439 balls seen against 383, robots followed 86% against 87%. **round3 alone is still the default.** Checked by replaying saved boxes of 7 matches through `detect.run`: same rows, fingerprints and plates as the measured rule, and one model gives the same file as before. **Not proven:** both real models in one process, GPU memory, and the time. To find out, only once the user frees the GPU: `/Users/darren/KalipScout/.venv/bin/python /Users/darren/.kalipscout-work/combo/gpu_run.py` (one Kaggle batch, Q10 with round3, the pair and streak1). If it holds, make the pair `run.MODEL`.
- **Weights:** `models/` is not in git. In this worktree `round3.pt` is a link to the main folder and `balls/streak1.pt` a copy of `~/.kalipscout-work/streak/streak1.pt`; copy that one to the main folder when merging. It is in `balls/` because the old `worker.py` takes the newest `models/*.pt`.
- **Robot matching was random, fixed:** `tracks._views` grouped looks with 3 random tries, so the same boxes gave one Q18 robot 30% to 54% followed. Now 30 tries and a fixed seed, so a video always gives the same answer. With 30 tries Q18 no longer depends on the seed; P4 still does (one robot 64% or 78%), so that robot's match is a close call, only repeatable. The 7-match detector comparison was made before this, so differences of a few percent in it are noise.
- **Close to the limit (0.55):** 3w7IwduLGb8 and BRREQ Q17 at 0.56. Feature matching is random, so two runs differ slightly.
- **Time for the field, one match, one Colab core:** about 490 s, of which 60 to 75 s are the judging over the match and about 100 s the look for camera changes. A stream with several cameras pays the judging once per camera.
- **Balls in fast matches:** the seen share is about 84% at Berkeley but 13 to 32% in the fastest matches elsewhere. Causes: blurred balls (round3 finds 27 of 77) and hives cut off by the picture. The missing balls are counted from the tips and carry no shooter; the page splits them by each robot's share of the seen ones (16% misplaced on 8 matches, an even split 30%). Counting launches was tried and is no better than an even split.
- **Livestreams:** paste a link on the Vision page, choose Livestream. Run through the real queue on the Mac: Utah 39 of 39, Romania ROB1M3 20 of 20 (3 stopped starts), Brazil BRREQ day 2 11 of 11, all named with no question asked. One 3.7 hour stream took 17 s, most of it waiting for downloads.
- **Section downloads** go through `run.download`: up to 4 tries, length checked, exact cut on the Mac's video chip (0.25 of a core; the software encoder took 5 to 7 cores). `video.fetch_section` is still used by the old `worker.py` and has none of this.
- **Streak training is done** (`bench/streak/`): streak1 is used for balls only, a blended single model was tried and rejected. For any later training keep Shanghai (NnJI7Oynnr8), Bz11, EFLY, P4, P6 out, and save the weights at every checkpoint.
- YouTube refuses Colab, so videos are fetched on the Mac. It also refuses yt-dlp without its `[default]` extras.
- Free Colab gives one GPU at a time and took one back after about two hours.
- Wide lenses bend the floor: robot positions near the closest wall are rough there.
- **Streams that switch cameras:** `kscout/cuts.py` finds the changes and tracks the field per camera; numbers in `bench/CUTS.md`. `field_track.track` calls `cuts.follow`. Rerun with it: Q03 and the three videos that lose their signal (K5YZrcz5puc, Y6uT5ziHRJY, zTEYuu9a0y4), all 8 hives exact.
