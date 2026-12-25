# Feature Specification: Vision v2, any match video to scouting data

**Feature Branch**: `014-vision-v2`
**Created**: 2026-12-25
**Status**: Approved in chat by the user, who waived review of this written spec and the plan
**Input**: Take any BIOBUZZ video (YouTube link or upload; qualifier, practice or world-record run; handheld or fixed camera) and produce accurate scouting data without manual labeling or setup.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Balls scored from any video (Priority: P1)

A scout pastes a YouTube link or uploads a video. Without marking the start, calibrating or tapping robots, they get balls scored and hive tips per alliance, with a replay that shows each counted ball.

**Why this priority**: Balls going into the goal is the main thing the user wants, and today's counts are unusable.

**Independent Test**: Run held-back videos and compare tips with official results and scored balls with hand-checked counts.

**Acceptance Scenarios**:

1. **Given** a fixed-camera match, **When** it is processed, **Then** tips and scored balls appear per alliance and each one links to its moment in the video.
2. **Given** a handheld video that pans and zooms, **When** it is processed, **Then** the field and hive outlines stay on the real field and hives.
3. **Given** a video where the field can't be found, **When** it is processed, **Then** the app says so and shows no made-up numbers.

---

### User Story 2 - Which robot did it (Priority: P2)

A scout sees launched and scored balls, leave and park for each robot, tied to a team number.

**Why this priority**: Scouting decisions are about teams, but this depends on correct counts first.

**Independent Test**: Compare leave and park with official results, and shooter credit with hand-checked shots.

**Acceptance Scenarios**:

1. **Given** two robots crossing, **When** they separate, **Then** each keeps its identity or is marked unknown.
2. **Given** a shot whose shooter is unclear, **When** results are shown, **Then** it counts for the alliance and is listed as unknown.

---

### User Story 3 - Paths, cycles and patterns (Priority: P3)

A scout sees each robot's path on a field map, its auto routine, its pickup, travel and shoot cycles, and the spots and routes it repeats across matches.

**Why this priority**: Valuable for strategy, and only trustworthy once tracking is.

**Independent Test**: Compare paths with hand-marked positions and check cycles against the replay.

**Acceptance Scenarios**:

1. **Given** a processed match, **When** a robot is opened, **Then** its path, heatmap and cycle list are shown, with gaps where it was not visible.
2. **Given** several matches of one team, **When** the team is opened, **Then** its repeated pickup and shooting spots are shown.

---

### User Story 4 - Simple check and fix (Priority: P2)

A scout checks a match in one screen: replay, running count, and a short list of doubtful moments to accept or correct.

**Why this priority**: The current workflow is convoluted, and corrections are the best new training examples.

**Independent Test**: A person new to the screen can go from link to checked result without instructions.

**Acceptance Scenarios**:

1. **Given** the app is unsure of the start time, field or a robot, **When** processing ends, **Then** it asks only for that one fix.
2. **Given** a correction, **When** it is saved, **Then** totals update without processing the whole video again.

---

### User Story 5 - Training that doesn't need the user (Priority: P2)

The system finds videos, labels frames, trains and tests by itself, and keeps a new model only when it is better.

**Why this priority**: The user's labeling time was the bottleneck.

**Independent Test**: Run one full round with no human labels and compare scores on held-back videos.

**Acceptance Scenarios**:

1. **Given** a worse model, **When** a round ends, **Then** the current model stays in use.
2. **Given** any held-back video, **When** training data is built, **Then** none of its frames are included.

### Edge Cases

- Several matches, replays or talking segments in one long stream.
- Scoreboard graphics that hide part of the picture, or no scoreboard at all.
- Practice with one alliance, 1 or 2 robots, or a partial field.
- A referee or spectator blocking a hive or robot.
- Balls that bounce out, fly past, or drop when a hive tips.
- Several balls entering a hive at almost the same moment.
- Low resolution, low frame rate, or variable frame rate.

### User Story: Matches of an event livestream (added 2026-12-25)

A scout pastes the link of a long event livestream and gets a list of its matches: name, time, teams, status. Clicking one jumps to it. They choose which ones to analyze. Not for practice matches.

**Acceptance Scenarios**:

1. **Given** a stream that FTCScout lists for one event, **When** it is added, **Then** its matches appear by name without any question. Otherwise the app asks for the event code, and "it has no code" still gives an unnamed list.
2. **Given** the list, **When** matches are chosen, **Then** only those are queued, one after another, each with only its own section of the stream and with its start and teams known. Nothing is queued by itself.
3. **Given** a stream that shows one day of a longer event, **Then** matches from other days are not reported as missing.
4. **Given** a gap in the recording, a stopped start, or a match before the event, **Then** the list says so, and "select all" leaves stopped starts and practice out.
5. **Given** an analyzed match with an official result, **Then** the result page shows where both agree, differ, or have no answer. It calls neither side wrong, and the official score never fills in Vision's result.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST accept a YouTube link or an uploaded video.
- **FR-002**: The system MUST find each match's start by itself and let a person correct it.
- **FR-003**: The system MUST locate the field and both hives throughout the video, including when the camera moves.
- **FR-004**: The system MUST know where each hive's opening is and which side is up at any moment.
- **FR-005**: The system MUST count a ball as scored only when it goes in through a hive opening and does not come back out, excluding tips.
- **FR-006**: The system MUST detect hive tips and flag matches where tips and ball counts disagree.
- **FR-007**: The system MUST track up to four robots and keep each identity, or mark it unknown.
- **FR-008**: The system MUST credit each launch to a robot or mark it unknown.
- **FR-009**: The system MUST report leave and park per robot.
- **FR-010**: The system MUST produce field paths, heatmaps, cycles and repeated spots, showing gaps as gaps.
- **FR-011**: Every reported number MUST carry a confidence level and link to its moment in the video.
- **FR-012**: Changing counting rules or saving a correction MUST NOT require re-analyzing the video images.
- **FR-013**: Training MUST run without human labels and MUST keep a held-back test set separated by event and video.
- **FR-014**: A new model MUST replace the current one only if it scores better on the held-back set.
- **FR-015**: Vision MUST be its own section of the app, and its results MUST stay usable by the scouting screens.
- **FR-016**: YouTube matches MUST play from YouTube with no stored video. Uploaded originals MUST be deleted after processing, keeping only a small copy.
- **FR-017**: Storage MUST stay within the current free, capped plan, removing the oldest unpinned copies first.

### Key Entities

- **Video**: source, camera behavior, and the matches found in it.
- **Match analysis**: one processing result, with model version, flags and confidence.
- **Track**: a robot or ball over time, in the picture and, for robots, on the field.
- **Event**: a launch, score, miss, bounce-out, tip, pickup, leave or park, with time and confidence.
- **Correction**: a person's fix to an event, identity or start time.
- **Benchmark**: held-back videos with official results and checked counts.

## Success Criteria *(mandatory)*

### Measurable Outcomes

All accuracy is measured on held-back videos and reported separately for fixed and handheld cameras.

- **SC-001**: Hive tips, leave and park each match official results at least 90% of the time.
- **SC-002**: Scored balls per alliance are within 15% of the checked count, as a median across matches.
- **SC-003**: Visible robots are tracked at least 85% of the time.
- **SC-004**: At least 80% of launches credited to a robot are credited to the right one.
- **SC-005**: A match finishes in under 10 minutes on the processing machine.
- **SC-006**: At least 80% of fixed-camera matches need no manual setup.
- **SC-007**: A training round completes with no labeling by the user.

## Assumptions

- Official results cover tips, leave and park for events on FTCScout. Shot counts need clips checked by agents, which is weaker evidence than a person's count and is reported as such.
- Internet videos vary in rules and penalties, so a score in a title is only a rough check.
- Berkeley Q17, Q18 and P1 stay held back. home401 was used in training, so it is a development clip and not a test.
- Processing stays on the user's computer or Colab. The web app does not analyze video itself.
- Live streaming and combining several cameras are out of scope.
- Nothing is deployed, and the production database is not written to, until the user reviews the work.
