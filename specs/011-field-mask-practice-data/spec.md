# Spec 011: Field mask, partial-field cameras, round-4 practice data

**Branch**: `011-field-mask-practice-data` | **Date**: 2026-12-10 | **Status**: agreed in chat (field mask yes; make
practice work when a camera sees only part of the field; build pre-label set 4 from last night's garage clips)

## Why

- Detections outside the field (robots on the bench, people, balls on the floor outside the wall) feed the tracker
  and the arc tracker. The calibration already knows where the field is (4 corners -> floor homography) but nothing
  uses it as a mask.
- At home a camera often sees only part of the field: the near corners sit far below the frame and robots drive out
  of shot. Calibration allows off-picture corners, but its margin is 6% of the width, too small to place a near corner
  from a low tripod. Leaving the visible area then raises `low_tracking` as if the tracker failed.
- The detector (round3, 165 frames) has never seen the garage: clutter, posters, clear bins, a phone wide lens.

## User stories

- **US1 (P1) Field mask.** A robot detection counts only if its box bottom-center lands on the field (grown by a
  margin). A ball counts only if it is above the field's floor area in the image (it can be in the air, so its own
  floor projection means nothing). Everything else is dropped before tracking and shot finding.
- **US2 (P1) Partial-field cameras.** The Calibration screen gives enough room to place corners that are out of shot.
  Processing reports how much of the field the camera sees, and a robot that is out of shot is not reported as a
  tracking failure when the camera doesn't see the whole field.
- **US3 (P1) Round-4 pre-label set.** Frames sampled from last night's garage clips (`~/Downloads/IMG_3975-3978.MOV`,
  `IMG_3569.mov`, `IMG_3570.mov`) are pre-labelled with round3 and written as a Label Studio import.

## Requirements

- **FR-1** `calib.FieldMask(H, w, h, grow_in)` holds the image-space floor polygon of the field grown by `grow_in`
  inches, plus, per image column, the lowest field row (`floor_bottom[x]`, -1 where the column has no field).
- **FR-2** Robots: keep a box if `image_to_field(bottom-center)` is inside `[-ROBOT_GROW, 144 + ROBOT_GROW]` on both axes
  (`ROBOT_GROW = 6` in).
- **FR-3** Balls (color and YOLO): keep if `y <= floor_bottom[x] + BALL_MARGIN_PX` (the ball is above or on the field
  in that column). `BALL_MARGIN_PX = 10`.
- **FR-4** Output JSON gains `field_visible` (0-1): the share of the 144x144 field whose floor is inside the frame.
- **FR-5** `low_tracking` is raised only when `field_visible >= 0.9`; below that, it becomes `out_of_shot` with a
  message saying the camera sees N% of the field. Same threshold, same per-slot behaviour.
- **FR-6** Calibrator: while a corner is still missing, the margin around the picture is 40% of the width (6% once all
  4 are placed, as today). It shows the visible-field share once 4 corners are placed.
- **FR-7** `kscout sample --out DIR` writes frames to DIR. `kscout prelabel --model M --frames DIR --out FILE` pre-labels
  with any model (YOLO-World stays the default when `--model` is omitted). Image paths stay relative to `data/`.
- **FR-8** Round-4 set: 150 frames in `data/frames4/`, `data/prelabel4.json`, `model_version = round3`.
- **FR-9** `--debug` video draws the mask outline so a bad calibration is visible.

## Out of scope

Fusing several cameras into one match; camera stabilization for handheld clips; YOLOE; training round 4 (needs the
labels first); masking by a hand-drawn polygon.

## Success

- SC-1 A robot box whose bottom-center maps outside the field never becomes a track; a self-check proves it.
- SC-2 A ball on the floor below the near wall line is dropped; a ball in the air above the field is kept.
- SC-3 Calibrating a low-angle garage frame, both near corners can be placed off-picture in one click each.
- SC-4 `data/prelabel4.json` imports into Label Studio with round3 boxes on ~150 garage frames (built: 149, 2,420 boxes).
