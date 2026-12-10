# Feature Specification: Goal-zone shot counting and editable calibration

**Feature Branch**: `006-goal-zone-shots`

**Created**: 2026-12-09

**Status**: Draft (design approved in brainstorm, 2026-12-09)

**Input**: Shots must follow an arc and make sense. Balls rolling on the ground shouldn't count. The point is to
replace a human tapping counts per team. Calibration has no precise way to mark the hive and is hard to edit
(dragging a box means reloading the page). Make the steps editable, clean and forgiving. One 80/20 pass.

## Goal

Per team, per period (auto/teleop), produce the numbers a human scout taps: **scored pollen, scored nectar,
shots, misses**. Tips are also tapped, but they move to a follow-up (see Out of scope).

## Evidence (corrected during implementation, 2026-12-09)

| Run (both fixed cameras) | Shots before | Unattributed |
|---|---|---|
| Q19 (home practice, one robot) | 329 | 208 |
| home401 (home practice, two robots) | 1647 | 1501 |

What the frames showed, some of it contradicting the first draft of this spec:
- **Most of the junk was the hive itself**: red and blue pixels on its moving frame, read as nectar.
- **The YOLO model doesn't see balls in flight** (it was trained on stills), and the color detector missed blurred
  ones. Shot rules can't count balls nobody detected, so the detector had to change too (FR-0).
- **The saved calibrations were not broken.** From a low side camera the near field corner really is below the frame,
  and one hive really does stand in front of the other. FR-12 was rewritten because the original would have
  blocked every correct calibration from that angle.
- Real shots measure 115-430 ball radii/s^2 of fall. Rollers and held balls measure about 0.

## Requirements

### Detection (`kscout/balls.py`)

- **FR-0 Balls in flight.** Pollen = pixels yellower (Lab b*) than a running background, so blurred balls are seen and
  resting ones fade out.

### Shots (`kscout/shots.py`, `kscout/process.py`)

- **FR-1 Hive zone.** The hive's crop and both cells, grown by `ZONE_GROW_R` ball radii. A shot enters it from outside
  and covers at least `MIN_TRAVEL` of the hive's height. Balls sitting in or poured out of the hive don't count.
- **FR-2 Arc check.** x(t) straight, y(t) a parabola, around zone entry. Accept when the fall is within `G_R` (ball
  radii/s^2, measured from footage, so no ball size is needed) and the wobble is at most `ARC_RMS_R`.
- **FR-3 Scored without tip state.** Scored = within `SETTLE_S` of entry the ball is still in the hive box. A ball
  that reappears by the hive right after and leaves it is a bounce-out, so a miss. The whole hive box is used, not
  the cells, because the cells swap places when it tips.
- **FR-4 Shooter.** Walk the arc back up to `BACKTRACE_S`; the first robot it runs into shot it. The shot's time is the
  launch, so auto/teleop stays right.
- **FR-5 Output shape unchanged.** Same `shots[]`, `robots[].launched/scored/auto_*` and flag fields, so the web
  app needs no changes. "Launched" in the UI now means shots at the hive, which is what a scout taps as
  shots + misses.
- **FR-6 Units.** Shot thresholds are in ball radii or seconds, not pixels. Values live as constants
  at the top of `shots.py`, next to the existing ones.
- **FR-7 Check.** Tests in `tests/test_core.py`, with synthetic tracks: a ballistic arc into a cell
  (scored), a bounce-out (missed), a flat roller through the zone (rejected), a stationary ball in the cell
  (rejected), and a broken arc whose first point is far from the robot (still attributed by back-tracing).

### Calibration (`web/components/Calibrator.tsx`)

- **FR-8 Editable boxes.** Every box can be moved by dragging its body and resized by dragging its corner
  handles, like corner points today. Clicking a step selects it, and a new drag on an empty spot redraws it.
- **FR-9 Undo.** An Undo button (and Ctrl/Cmd-Z) reverts the last corner or box change. History lives only in
  the component.
- **FR-10 Fewer steps.** Each hive's crop is built automatically as the union of its two cells, padded by 10%.
  It's shown, and it's editable if the member drags it, but it's no longer a required step. The saved JSON
  shape (`hives.{side}.crop`, `cells[2]`) doesn't change.
- **FR-11 Zone overlay.** Draw each hive's zone (FR-1, using a typical ball radius estimated from the frame
  size) as a faint outline, so the member can see what counts as "at the goal".
- **FR-12 Validate before save.** Block only crossed or in-line corners. Warn (don't block) on a corner outside the
  frame, a very wide cell, or two identical cells. Overlapping hives are normal from the side.
- **FR-13 Reload bug.** Reproduce "have to reload to change a box" in the browser, in both standalone
  `/calibrate/[camera]` and the embedded Record-job flow (including re-entering calibration after it was saved
  once), and fix the cause. Re-entering calibration from a job must be possible without a reload.
- **FR-14** A zoom loupe while placing or dragging.

## Acceptance (guesswork, per the user; no hand count)

- **AC-1** home401: bursts of shots that line up with what's visible in the footage. The clip's 401-point title is
  **not** used as truth, per the user.
- **AC-2** Q19: no single robot over ~40 shots, and no shot attributed from the
  crowd or a shirt. The `shot_flood` flag doesn't fire.
- **AC-3** the tests pass.
- **AC-4** In the browser: draw all calibration steps, move and resize a box, undo, redo a step, re-enter
  calibration from a Record job, and save, all without a reload. Validation blocks crossed corners.

## Out of scope

- **Tip detection** (follow-up, next pass): re-check `kscout/tips.py` once calibrations are precise. Tips are a
  scouting number and drive the game score, so this follow-up matters.
- Airballs that never come near the hive aren't counted as misses (known ceiling).
- Ground-ball heat maps (v2). Track stitching or Kalman filtering. Training a shot classifier.
