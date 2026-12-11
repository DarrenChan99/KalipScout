# Implementation Plan: Field mask, partial-field cameras, round-4 practice data

**Branch**: `011-field-mask-practice-data` | **Date**: 2026-12-10 | **Spec**: `specs/011-field-mask-practice-data/spec.md`

## Summary

Use the existing floor homography as a field mask: robots are kept by their floor point, balls by "is there field
directly below this pixel". Report the visible share of the field, and stop calling an out-of-shot robot a tracking
failure on partial-view cameras. Widen the Calibrator margin while corners are missing. Generalize `sample`/`prelabel`
and build the round-4 garage pre-label set with round3.

## Technical Context

**Language/Version**: Python 3.12 (`kscout`), TypeScript 5 (Next 16, React 19)
**Primary Dependencies**: none new (OpenCV, numpy, ultralytics already installed)
**Storage**: none new; `field_visible` rides inside the existing `vision_match.data` jsonb
**Testing**: `uv run pytest` (`tests/test_mask.py`, plus existing `tests/test_process.py`); `node --test tests/*.test.ts` for web
**Target Platform**: Mac worker + browser
**Constraints**: mask must not slow the per-frame loop (precompute once per run; per-detection checks are O(1))
**Scale/Scope**: ~4,800 frames/match; 150 frames for round 4

## Constitution Check

`.specify/memory/constitution.md` is the unfilled template: no gates. Working rules from 010: smallest diff, reuse
existing patterns, one runnable check per non-trivial path. Pass before and after design.

## Project Structure

```text
kscout/calib.py      + field_mask(), field_visible()          (FR-1, FR-4)
kscout/process.py    filter robot boxes + balls, flags, debug outline (FR-2, FR-3, FR-5, FR-9)
kscout/label.py      prelabel(model=, frames=, out=)         (FR-7)
kscout/__main__.py   --out on sample; --model/--frames/--out on prelabel
web/lib/calib.ts     + visibleShare(H, w, h)                  (FR-6)
web/components/Calibrator.tsx  bigger margin while placing; visible-share line
tests/test_mask.py   pytest (SC-1, SC-2)
web/tests/calib.test.ts  + visibleShare case
data/frames4/, data/prelabel4.json  (generated, gitignored like data/frames)
```

## Design decisions

- **Robot filter after `model.track`**, not before: ultralytics tracks inside `track()`. Off-field tracks still get ids
  but never enter `boxes`/`tracks`, so they can't be assigned, bound or attributed. Good enough; ByteTrack ids are cheap.
- **Ball test = column lookup.** `floor_bottom[x]` from `cv2.fillPoly` of the grown field polygon (projected corners,
  clipped by the raster). A ball is kept if `y <= floor_bottom[x] + 10`. A ball in flight above the field passes; a ball
  on the floor between the camera and the near wall fails. Balls beside the field at shelf height can still pass; they
  are static, and shots must end in a hive zone anyway.
- **`field_visible`** = share of a 1-inch grid over the field whose image point is inside the frame (and in front of the
  camera, `w > 0` in the homogeneous divide). Python and TS compute it the same way.
- **Flag rename, not removal**: `out_of_shot` keeps the per-slot record so Review still shows it, just worded honestly.
  The web treats unknown flag kinds generically (checked: flags render `msg`).
- **Calibrator margin** 40% while `corners.length < 4`, else 6%. The view already refits to placed corners.
- **Prelabel** reuses the YOLO-World code path; with `--model`, load `YOLO(model)` and use its own class names, mapping by
  name onto `game.CLASSES` so a different class order can't mislabel.

## Delivery

One commit per story (US1, US2, US3) after each one's check passes. Run the round-4 build last (US3) since it is
independent and slow-ish (150 predicts at 1280 on MPS ~1 min).
