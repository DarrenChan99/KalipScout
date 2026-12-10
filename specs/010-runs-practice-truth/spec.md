# Spec 010: Runs, practice videos and shot ground truth

**Branch**: `010-runs-practice-truth` | **Date**: 2026-12-10 | **Status**: approved in chat (brainstorm sections 1-3)

## Why

- Match Review's robot box trails behind a moving robot for the whole match. Cause: boxes are stored every 0.2 s
  (`kscout/process.py` `_every(seq, 0.2)`) and the overlay draws the *nearest* one, so the box freezes then jumps.
- There is no way to know if a new model is better at shots: no ground truth, no history (re-processing overwrites).
- Home practice videos can't be analyzed: the Record page needs a FIRST event schedule.
- The user wants to name and comment on results, and keep stats after deleting the video (already exists:
  "Delete video" keeps data; it only needs a clearer label).

## User stories

- **US1 (P1) Box follows the robot.** In Match Review the robot box moves smoothly with the robot.
- **US2 (P1) Practice video.** On Record, a Practice toggle analyzes any video with 1-4 robots, no event, team
  numbers optional. It shows up in Match Review and in `/vision` under PRACTICE, and never touches team stats.
- **US3 (P2) Runs.** Every processing of a video is kept as a run (model, settings, time, results). A session (one
  video) has a name and notes; each run has a name and comment. Review can switch runs, make one current (current
  drives team stats), and re-process the video into a new run.
- **US4 (P2) Ground truth.** In Match Review "Truth" mode the user taps S (scored) / M (missed) when a ball leaves the
  robot, 1-4 picks the robot, Z undoes. Taps belong to the video. A table scores every run against them.

## Requirements

- **FR-1** The overlay interpolates each robot box between the two stored boxes around the playhead (gap ≤ 0.5 s),
  else shows the nearest within 0.3 s as today. (Checked: processing timestamps already start at frame 0.)
- **FR-2** Practice jobs use `event = 'PRACTICE'` and a slug match name (`[A-Za-z0-9-]{1,16}`, default `p<MMDD>-<HHMM>`).
  A slug already used by a PRACTICE session is rejected.
- **FR-3** A slot's team value `-1` means "robot here, no team number". Practice picks a robot count 1-4 and fills the
  first N slots (R1, R2, B1, B2) with `-1` unless a number is typed. Calibration asks to tap exactly those slots.
- **FR-4** PRACTICE sessions never write `vision_robot_match`.
- **FR-5** Every sync of a result inserts a run (deduped by `processed_at`) and makes it current. Existing matches get
  one run each at migration; existing flags attach to that run.
- **FR-6** Shot flags are per run.
- **FR-7** Session name/notes and run name/comment are editable by leads; saved on blur.
- **FR-8** "Make current" copies the run's data to the session and rebuilds that match's team-stat rows.
- **FR-9** "Re-process" queues a job that reuses the original job's calibration and taps and skips downloading. If
  the Mac no longer has the cut, the job fails with that message. The video is re-uploaded only if none exists.
- **FR-10** Truth taps: `t` (match time, s), `kind` scored|missed, optional slot. Saved immediately.
- **FR-11** Scoring: greedy one-to-one match of shots to taps by time, nearest first, within ±0.5 s. Reports taps,
  found, false, missed, recall, precision, scored-count error (detected scored − tapped scored), median timing
  offset (shot t − tap t), and robot-correct rate over taps with a slot. Unmatched items are listed and seekable.
- **FR-12** "Delete video" is labelled "Delete video, keep data".

## Out of scope

Side-by-side overlays of two runs; picking a model for re-process (uses the worker's latest); Hungarian matching
(greedy can mis-pair inside a dense volley, totals stay right); a separate `/practice` page (`/vision` lists sessions).

## Success

- SC-1 A moving robot's box stays on it at 1× and 0.25×.
- SC-2 A practice video with 2 robots and no team numbers processes end to end; no `vision_robot_match` rows appear.
- SC-3 Re-syncing the same output twice makes one run; processing twice makes two; switching runs switches shots.
- SC-4 With taps on a clip, the score table shows recall/precision per run and clicking a miss seeks to it.
