# Research: Vision v2

Choices marked *to test* are starting points. The benchmark decides.

## Truth without human labels
- **Decision**: FTCScout official tips, leave and park, plus short clips counted independently by two agents, with disagreements resolved from the frames.
- **Rationale**: all 26 Berkeley matches have official per-robot and per-alliance results.
- **Limit**: official data has no shot counts. Agent-checked counts are weaker evidence than a person's.

## Locating the field with a moving camera (*to test*)
- **Decision**: solve the full 3D camera pose from known points (field corners, hive frame, cell corners, AprilTags where readable), carried between frames by background motion.
- **Rationale**: one pose gives floor positions and hive openings. A handheld camera mostly rotates, so frame-to-frame alignment should be reliable, and one annotated frame can label a whole video.
- **Alternatives**: the current fixed floor homography (fails on handheld video and says nothing about hive height); a keypoint model alone (needs labels first, which this method can generate).

## Balls (*to test*)
- **Decision**: detect at full resolution in crops around hives and robots, then link with motion and gravity.
- **Alternatives**: whole frame at 1280 px as today; color and motion only; a heatmap model over several frames.

## Counting a score (*to test*)
- **Decision**: a track that crosses the opening of the up cell from outside and isn't seen leaving. Tips empty the cell and give a check on the count.
- **Rationale**: today's rule accepts any ball that ends inside a large box covering both cells.

## Robots
- **Decision**: detector plus tracker on field positions, using alliance color, appearance and known team numbers. Ambiguous means unknown.
- **From Parallax**: positions in field coordinates, and re-checking identity after the whole match has been seen. Its code is AGPL-3.0; ideas only are used here.

## Storage
- **Decision**: stay on Vercel Blob. YouTube matches store no video.
- **Rationale**: a 480p match is about 3.5 MB. The user does not want to enter a credit card, and R2 bills automatically past its free amount.
