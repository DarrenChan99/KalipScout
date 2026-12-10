# Tasks: Field mask, partial-field cameras, round-4 practice data

Design docs: `specs/011-field-mask-practice-data/` (spec, plan, research, data-model, contracts/cli.md, quickstart).
Tests: spec success criteria SC-1/SC-2 ask for a runnable check, so the mask gets a pytest file.

## Phase 1: Setup

- [X] T001 Branch `011-field-mask-practice-data` exists and `.specify/feature.json` points at it (done during plan)

## Phase 2: Foundational

- [X] T002 Add `FieldMask(H, w, h, grow_in)` (`data-model.md` FieldMask.poly, FieldMask.floor_bottom, FieldMask.H) and `field_visible(H, w, h)` (1-inch grid, in-frame share, ignore points behind the camera) in kscout/calib.py
- [X] T003 Add `FieldMask.robot_ok(box)` (FR-2, `ROBOT_GROW = 6`) and `FieldMask.ball_ok(x, y)` (FR-3, `BALL_MARGIN_PX = 10`) in kscout/calib.py
- [X] T004 [P] pytest for T002-T003 on a synthetic homography: off-field robot dropped, ball in air above field kept, ball below near wall dropped, full view ≈ 1, half view ≈ 0.5, in tests/test_mask.py

## Phase 3: US1 Field mask (P1)

Goal: off-field detections never reach tracking or shot finding. Independent test: T004 plus `tests/test_process.py` still pass.

- [X] T005 [US1] In kscout/process.py build the mask once after calibration load; skip robot boxes failing `robot_ok` before they enter `boxes`/`tracks`; filter the merged ball list with `ball_ok` before `arcs.step`
- [X] T006 [US1] In kscout/process.py `--debug` draws `mask.poly` outline in green on every written frame (FR-9)

## Phase 4: US2 Partial-field cameras (P1)

Goal: partial views calibrate easily and are reported honestly. Independent test: synthetic half-view run flags `out_of_shot`; Calibrator places a corner 40% below the picture.

- [X] T007 [US2] In kscout/process.py write `field_visible` (`data-model.md` Match output.field_visible) into the output JSON and raise `out_of_shot` instead of `low_tracking` when it is < 0.9 (`data-model.md` Match output.flags[].kind) (FR-4, FR-5)
- [X] T008 [P] [US2] Add `visibleShare(H, w, h)` (field->image homography, same grid rule as T002) in web/lib/calib.ts with a case in web/tests/calib.test.ts
- [X] T009 [US2] In web/components/Calibrator.tsx use a 40%-of-width margin while fewer than 4 corners are placed, and show "Camera sees N% of the field" once the grid is valid (FR-6)
- [X] T010 [P] [US2] Add `field_visible?: number` to the match data type in web/lib/types.ts

## Phase 5: US3 Round-4 pre-label set (P1)

Goal: 150 garage frames with round3 boxes ready for Label Studio. Independent test: quickstart step 5.

- [X] T011 [P] [US3] `sample --out DIR` in kscout/__main__.py (pass through to `video.sample(out_dir=)`), per contracts/cli.md
- [X] T012 [US3] `prelabel(model=None, frames=, out=, conf=)` in kscout/label.py: YOLO-World path unchanged; with a model, map its names to `game.CLASSES` by name, `model_version` = stem; reject frames outside `data/`; CLI flags in kscout/__main__.py
- [X] T013 [US3] Build the set: `kscout sample` 25 frames each from IMG_3975-3978.MOV, IMG_3569.mov, IMG_3570.mov into data/frames4, then `kscout prelabel --model models/round3.pt --frames data/frames4 --out data/prelabel4.json` (`data-model.md` Label Studio import)

## Phase 6: Polish

- [X] T014 Update docs/VISION-DATA.md (mask step, `field_visible`, `out_of_shot`) and docs/TRAINING.md (round-4 commands)
- [X] T015 Run `uv run pytest`, `cd web && node --test tests/*.test.ts && npx tsc --noEmit`; mark tasks done; commit per story

## Dependencies

T002-T003 → T004, T005, T007. T005 → T006. US2 web tasks (T008-T010) independent of Python. US3 independent of US1/US2.
Parallel: T004 ∥ T008 ∥ T010 ∥ T011.

## Implementation strategy

MVP = US1 (mask). US2 and US3 are independent and land after. All three are P1 and small, so ship together.
