# What vision pulls, and how

Source of truth: `kscout/process.py` and the modules it calls. Every threshold named here lives in code;
change the code, then this file. All times are match time, where `t = 0` is the AUTO start.

## Inputs to one `kscout process` run

| Input | Where from | Hard requirement |
|---|---|---|
| Match video | `kscout cut` → `data/matches/<event>/<match>.mp4`. Re-encoded H.264 at constant 60 fps, 3 s pad each side | Must be constant fps. VFR phone video breaks the 30/38 s boundaries |
| `video_offset_s` | Sidecar `<match>.json`, written by `cut` from a hand-entered `--start` | Wrong start = wrong auto/teleop split, leave and park |
| Calibration | `camera.calib` in Neon (web `/calibrate`), cached to `calib/<camera>.json` | 4 field corners plus, per hive, a crop box and 2 cell boxes. **Resolution must equal the video's** |
| Teams | `--teams R1,R2,B1,B2` | Order defines the slots |
| Detector | `models/kscout.pt` (4 classes: robot, pollen, red_nectar, blue_nectar). If missing, YOLO-World "robot" only, and balls come from color+motion | — |
| Slot assignment | OpenCV click window on the t≈2 s frame, or `--auto` (bumper colour, then left-to-right image order). Cached to `out/<event>/<match>.assign.json` | The click window needs a display; `--auto` doesn't, but it guesses R1 vs R2. Fix with `kscout swap` |

## Per-frame loop (about 30 Hz, t from −0.5 to 159 s, so about 4,800 frames)

1. **Robots:** YOLO + ByteTrack (`imgsz 1280`, `conf 0.15`, MPS). Each robot box joins a track by tracker id.
   Every 0.5 s a track gets an **alliance hint** from bumper pixels: saturated red vs blue, at least 2% of the box, and 2× dominance.
   Robot boxes whose bottom-center maps outside the field (grown 6 in, `calib.FieldMask.robot_ok`) are dropped before
   they join a track: robots on a bench, people.
2. **Balls**, from two sources merged into one list:
   - Color+motion: HSV ranges (`balls.HSV`), AND a frame difference above 25 gray levels, with blob radius 2–30 px and aspect ratio ≤ 4.
   - YOLO ball classes. A YOLO box replaces any color blob within 2 radii.
   - Field mask (`FieldMask.ball_ok`): a ball is kept only if there is field at or below it in its image column (+10 px).
     A ball can be in the air, so its floor projection means nothing. One camera can't tell a ball on the floor beside a
     slanted side wall from one in the air above it, so the mask only drops balls in columns with no field and balls
     below a near wall that's in shot. `--debug` draws the mask outline in green.
3. **Arc tracker** (`shots.ArcTracker`): drops balls inside any robot box (held balls, bumpers). Links each ball to an
   existing flight by greedy nearest neighbor (gate 60 px on the 2nd point, then 30 + 0.8·speed px, with a +25 px penalty for a
   color mismatch). A flight ends after a 0.15 s gap.
4. **Hives:** a 32×32 grayscale crop of each hive's calibrated box, every frame.

## After the loop

| Step | Rule | Flag it can raise |
|---|---|---|
| Slot binding | Tracks on the assignment frame (the frame in t = 0–8 s showing the most robots) become R1/R2/B1/B2. A later track lasting ≥ 0.4 s re-binds to the nearest *lost* slot of its hinted alliance. If none is lost, a track lasting ≥ 2 s fills a slot nobody was assigned to | `rebind` (slot, gap s), `late_fill` |
| Hive tips | Bi-stable crop: changed for ≥ 0.5 s, then stable for ≥ 1 s, and (after the first flip) it must look like the *other* reference state. Anything else is an occluder | — |
| Shot = flight | ≥ 5 points, peak speed ≥ 60 ball radii/s (rolling balls are excluded) | — |
| Shooter | The flight's first point lies within 0.6 × box height of a slot's box (box taken nearest in time, within 0.25 s). Closest box wins | `unattributed_shots`: these count for nobody |
| Scored | Any of the last 3 points lies inside the cell facing **up** at that moment in **either** hive (the tip count gives the up cell), grown by 2 radii. `hive` records which hive. ⚠ Whether a shot into the opponent's hive should count: verify against the manual | — |
| Ball kind | Confidence-weighted vote across the flight; YOLO counts double. Red and blue nectar collapse to `nectar` in counts | — |
| Shot conf | mean(det conf) × min(1, points/10) × (0.5 if unattributed) | — |
| Field position | Bottom-center of the robot box through the floor homography, clipped to 0–144 in, bucketed at 5 Hz, then a 5-bucket running median | — |
| Leave | Position at t = 30 is > 12 in from every wall. `null` if the robot wasn't seen within 1.5 s | — |
| Auto / teleop park | Position at t = 30 / t = 158 inside the alliance loading zone ± 6 in. `null` if not seen | — |
| Est. points | 2.5 × pollen scored + 5 × nectar scored (`game.POINTS`). Tip value is already spread across the pollen; leave and park aren't counted. ⚠ Nectar = 5 is an estimate | — |
| Coverage | `tracked_pct` = share of 0.2 s buckets in 0–158 s with a position | `low_tracking` if < 70%; `out_of_shot` instead when `field_visible` < 0.9 |
| Auto path | Samples with t ≤ 30. Blue is rotated 180° onto the red side so routines overlay | — |

## Output: `out/<event>/<match>.json` (`schema: 1`)

- Top level: `event, match, camera, video, video_offset_s, fps, width, height, processed_at, model, teams{slot: team}, field_visible`
  (share of the field floor inside the frame, 0-1; the Calibration screen shows the same number).
- `tips.{red,blue}[]`: `{t, period, conf}`. **Alliance-level; tips are not attributed to a robot.**
- `shots[]`: `{id, t, slot, team, kind, ball, scored, hive, period, conf, pts[[t,x,y]...]}`. `pts` are in image pixels (for the overlay).
- `robots[]` (always 4): `{slot, team, alliance, leave, auto_park, teleop_park, tracked_pct, est_points, launched{pollen,nectar},
  scored{pollen,nectar}, auto_launched, auto_scored, samples[[t,x,y]], auto_path, boxes[[t,x1,y1,x2,y2]] every 0.2 s}`.
- `flags[]`: `{t, kind, slot?, msg}`, where kind is one of `rebind | late_fill | low_tracking | out_of_shot | unattributed_shots | auto_assigned | shot_flood` (> 400 shots: moving camera or bad HSV).

## Into Postgres (`kscout sync`)

- `vision_match`: the whole JSON, keyed by (event, match). Match Review reads this.
- `vision_robot_match`: one row per team per match. **Skipped if the robot was never seen** (no data, rather than zeros).
  `tips_alliance_*` copies the tip count of the **same-color hive** onto each robot of that alliance
  (`db.robot_rows`). `est_points` is stored per row; the Teams page averages it and marks a team
  **Nectar ✓** if it scored nectar in any match. ⚠ This assumes tipping the red hive benefits red. Verify against the manual.
- `vision_shot_flag`: "this shot is wrong", sent from Match Review. It's both a review queue and the source for the next round of training data.

## What vision does *not* produce today

- Points for leave, park, or tips credited per robot (est. points cover scored balls only).
- A robot credited for a tip.
- Teleop paths or a heatmap (`samples` holds the data, but nothing aggregates it).
- Defense, cycle times, or time spent per zone. All derivable from `samples` + `shots`, and none of it built yet.
- Anything usable from a moving camera. The homography and hive crops assume a tripod.

## Where it is fragile (watch on event day)

1. **Low side angle:** robots overlap in the image, so a shot's first point can sit near the wrong box. Expect misattribution, not misses.
2. **Hand-entered start time:** every period boundary rides on it.
3. **HSV ranges:** tuned for one venue's lighting. Check with `--debug` on the first match.
4. **Calibration resolution:** a 4K phone setting against a 1080p calibration aborts the run.
5. **Cost:** a match is about 4,800 YOLO frames at 1280 px, a few minutes on a Mac. This is the one heavy job in the system.
