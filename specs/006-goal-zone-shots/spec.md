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

## Evidence (from existing runs)

| Run | Shots now | Unattributed | Notes |
|---|---|---|---|
| Q19 (handheld) | 329 | 208 | One robot had 216; a red shirt was counted as nectar |
| home401 (static, 401 pts) | 1647 | 1501 | Robots tracked 97–100%, so the unattributed shots are broken or junk tracks |

- A pixel-space parabola test plus "starts near a robot" leaves home401 with **12** shots. The tracker splits
  flights into pieces, so filtering at launch undercounts. Counting has to happen where the ball ends up.
- The saved home401 calibration (`calib/job-d1115303.json`) is unusable: one corner is at y=1437 in a 1080-px
  frame, the red and blue hive boxes overlap, and the blue hive box covers 410×320 px. 487 tracks "end in a blue
  cell". No shot logic can be judged until calibration is precise.
- Tips: Q19 detected 0 per hive and home401 detected 1, which can't be right for 401 points. `scored` currently
  depends on tip state through `up_cells()`, so one missed tip makes every later scored ball count as a miss.

## Requirements

### Shots (`kscout/shots.py`, `kscout/process.py`)

- **FR-1 Hive zone.** Each hive's zone is its crop box grown by `ZONE_GROW_R` ball radii. A track is a
  **shot** only if it enters the zone from outside while moving (speed at entry ≥ the existing `MIN_SPEED_R`
  gate). Balls sitting in or beside the hive never count.
- **FR-2 Arc check.** Fit y(t) as a quadratic over the points from up to `ARC_WINDOW_S` before zone entry to
  the end of the track. Accept only if the fitted vertical acceleration is downward and within a factor
  `G_TOL` of gravity in ball radii per second squared (`g = 386 in/s²`, with ball radius from
  `BALL_RADIUS_IN` in `game.py`; ⚠ not in the repo yet, so start at 2.5 in and confirm from the manual. The
  loose `G_TOL` absorbs the error), and the RMS fit residual is ≤ `ARC_RMS_R` radii. This rejects shirts, robot parts and
  balls rolling on the floor.
- **FR-3 Scored without tip state.** Scored = the track's last points are inside either cell box of that hive
  (grown by the existing `CELL_GROW_R`), and it doesn't leave the zone again afterward. Missed = it entered
  the zone and then left, including bounce-outs. `up_cells()` and tip state no longer affect `scored`.
- **FR-4 Shooter.** Extend the fitted parabola backward in time, up to `BACKTRACE_S`. The shooter is the robot
  whose box (from `_BoxIndex.at(t)`) comes nearest the backward path, within `ATTR_K × box height`. If none,
  `slot = None`. The shot is still listed in review but counts for nobody, as it does now.
- **FR-5 Output shape unchanged.** Same `shots[]`, `robots[].launched/scored/auto_*` and flag fields, so the web
  app needs no changes. "Launched" in the UI now means shots at the hive, which is what a scout taps as
  shots + misses.
- **FR-6 Units.** Every new threshold is in ball radii or seconds, never raw pixels. Values live as constants
  at the top of `shots.py`, next to the existing ones.
- **FR-7 Check.** One small test, `tests/test_shots.py`, with synthetic tracks: a ballistic arc into a cell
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
- **FR-12 Validate before save.** Block Confirm, with an inline reason, when a corner is outside the frame or
  the two hive crops overlap. Warn, without blocking, when a cell is larger than 15% of the frame width.
- **FR-13 Reload bug.** Reproduce "have to reload to change a box" in the browser, in both standalone
  `/calibrate/[camera]` and the embedded Record-job flow (including re-entering calibration after it was saved
  once), and fix the cause. Re-entering calibration from a job must be possible without a reload.
- **FR-14 (stretch)** A zoom loupe while placing or dragging. Only if everything else is done.

## Acceptance (guesswork, per the user; no hand count)

- **AC-1** home401, re-run with a fresh, validated calibration: total scored lands roughly in **80–160**
  (401 pts at 2.5 per pollen and 5 per nectar). 0, or hundreds over, is a fail.
- **AC-2** Q19 (handheld, so less trustworthy): no single robot over ~40 shots, and no shot attributed from the
  crowd or a shirt. The `shot_flood` flag doesn't fire.
- **AC-3** `tests/test_shots.py` passes.
- **AC-4** In the browser: draw all calibration steps, move and resize a box, undo, redo a step, re-enter
  calibration from a Record job, and save, all without a reload. Validation blocks an off-frame corner.

## Out of scope

- **Tip detection** (follow-up, next pass): re-check `kscout/tips.py` once calibrations are precise. Tips are a
  scouting number and drive the game score, so this follow-up matters.
- Airballs that never come near the hive aren't counted as misses (known ceiling).
- Ground-ball heat maps (v2). Track stitching or Kalman filtering. Training a shot classifier.
