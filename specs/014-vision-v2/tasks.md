# Tasks: Vision v2

## Phase 1: Benchmark
- [ ] T001 `bench/manifest.json`: videos, match ids, starts, camera type, dev/test split (dropped: jobs are listed in the bench scripts)
- [ ] T002 `kscout/bench.py`: score tips, leave, park, balls; test with a made-up match (tips and robots done (`bench/tips.py`, `bench/robots.py`); ball scoring against eye counts was a temporary script, lost)
- [ ] T003 Record the current pipeline's score
- [x] T004 [P] Two independent agent counts of scored balls on short clips, disagreements resolved
- [x] T005 [P] Download more BIOBUZZ videos (world records, qualifiers, practice), logged with source ids

## Phase 2: Camera
- [x] T006 `kscout/camera.py`: 3D field points and pose solving, tested by projecting known points
- [ ] T007 Annotate one frame per video, propagate by background motion, measure drift on held-back frames (replaced: the camera is solved per video with no annotation)
- [ ] T008 Train a field keypoint model on the propagated labels (Colab) (dropped: not needed)

## Phase 3: Tips, leave, park
- [x] T009 Hive state per frame, tips against official results
- [ ] T010 Leave and park from robot positions against official results (measured, below target)

## Phase 4: Detection
- [ ] T011 Fixed held-back detection set; score round3 and round4 on it (101 hand-marked balls in `bench/streak/truth.json`)
- [ ] T012 Auto-label, check, train, compare, keep only if better (Colab) (streak training cut off by the restart; round3 stays)

## Phase 5: Balls
- [x] T013 `kscout/detect.py` and `tracks.py`: GPU pass to tracks file
- [ ] T014 `kscout/scoring.py`: entries, bounce-outs, tip cross-check, shooter (entries and shooter done; misses and bounce-outs not recorded)
- [ ] T015 Compare ball detection options on the same clips

## Phase 6: Scouting data
- [x] T016 `kscout/patterns.py`: smoothed paths, cycles, repeated spots

## Phase 7: App
- [x] T017 Vision section: link, progress, replay with running count, doubtful moments
- [x] T018 YouTube playback with no stored video; originals deleted after processing

## Phase 8: Event livestreams
- [x] T019 `kscout/stream.py`: find and name every match, official check
- [x] T020 Livestream job, event question, clickable match list, queue one, several or all
- [x] T021 Official check on the result page
- [ ] T022 One livestream match analyzed from start to finish (Utah Q20 is queued with its section downloaded)
