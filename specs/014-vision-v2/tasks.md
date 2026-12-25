# Tasks: Vision v2

## Phase 1: Benchmark
- [ ] T001 `bench/manifest.json`: videos, match ids, starts, camera type, dev/test split
- [ ] T002 `kscout/bench.py`: score tips, leave, park, balls; test with a made-up match
- [ ] T003 Record the current pipeline's score
- [ ] T004 [P] Two independent agent counts of scored balls on short clips, disagreements resolved
- [ ] T005 [P] Download more BIOBUZZ videos (world records, qualifiers, practice), logged with source ids

## Phase 2: Camera
- [ ] T006 `kscout/camera.py`: 3D field points and pose solving, tested by projecting known points
- [ ] T007 Annotate one frame per video, propagate by background motion, measure drift on held-back frames
- [ ] T008 Train a field keypoint model on the propagated labels (Colab)

## Phase 3: Tips, leave, park
- [ ] T009 Hive state per frame, tips against official results
- [ ] T010 Leave and park from robot positions against official results

## Phase 4: Detection
- [ ] T011 Fixed held-back detection set; score round3 and round4 on it
- [ ] T012 Auto-label, check, train, compare, keep only if better (Colab)

## Phase 5: Balls
- [ ] T013 `kscout/detect.py` and `tracks.py`: GPU pass to tracks file
- [ ] T014 `kscout/scoring.py`: entries, bounce-outs, tip cross-check, shooter
- [ ] T015 Compare ball detection options on the same clips

## Phase 6: Scouting data
- [ ] T016 `kscout/patterns.py`: smoothed paths, cycles, repeated spots

## Phase 7: App
- [ ] T017 Vision section: link, progress, replay with running count, doubtful moments
- [ ] T018 YouTube playback with no stored video; originals deleted after processing
