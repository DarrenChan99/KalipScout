# Research: spec 011

## Masking balls that may be in the air
- **Decision**: column test against the floor polygon (`y <= floor_bottom[x] + margin`).
- **Rationale**: the homography is floor-only, so a flying ball's projection is meaningless. Anything in the air above
  the field still has field directly below it in the image (camera roughly upright). Cost: one array lookup.
- **Alternatives**: full 3D camera model (needs intrinsics + height reference, not in calibration); hand-drawn
  polygon (extra UI, user said field mask from the calibration makes sense); no ball mask (shots already require
  ending in a hive zone, but flights can start from clutter and steal attribution).

## Partial-field cameras
- **Decision**: report `field_visible`; rename `low_tracking` -> `out_of_shot` when < 0.9; bigger corner margin.
- **Rationale**: on a partial camera, a robot outside the frame is expected, not a tracker failure. Leave/park already
  return `null` when unseen, so no wrong numbers are produced.
- **Alternatives**: multi-camera fusion (out of scope; one camera per session today); requiring full-field framing
  (contradicts the user's ask).

## Pre-labelling model for round 4
- **Decision**: round3 (fine-tuned, classes robot/pollen/red_nectar/blue_nectar).
- **Rationale**: in-domain fine-tune beats YOLO-World "toy car"/"yellow ball" prompts; fewer boxes to fix.
- **Alternatives**: YOLO-World (default, kept); YOLOE visual prompts (new dependency path, not needed for a pre-label).

## Video orientation
- **Decision**: no handling needed. Checked: OpenCV `CAP_PROP_ORIENTATION_AUTO = 1` and IMG_3570 (rotation 180) reads
  upright.

## Which clips
- **Decision**: all of last night's garage clips: IMG_3975-3978.MOV (handheld, 1080p30, 14-31 s; `IMG_3978 2.MOV` is a
  byte-identical duplicate, skipped) and IMG_3569.mov (720p, 256 s) / IMG_3570.mov (1080p, 316 s, low tripod-like angle).
  25 frames each = 150.
