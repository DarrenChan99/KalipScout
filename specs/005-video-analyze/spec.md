# Feature Specification: Analyze YouTube and uploaded match video

**Feature Branch**: `005-video-analyze`

**Created**: 2026-12-09

**Status**: Draft (design approved in brainstorm, 2026-12-09)

**Input**: "Drop in both YouTube URLs and videos to analyze them and automatically scout them. Bring the website
closer to ready; the model is decent on still images but lacks real tests on videos."

Serves two audiences equally: scouts on event day (upload a phone recording, get stats) and the team as a test
harness (run the model on many real videos and watch what it saw).

## User Scenarios & Testing

### User Story 1 - Analyze one match from a YouTube URL (Priority: P1)

A signed-in team member pastes a YouTube URL on the Record page, scrubs to the AUTO start, marks it, picks the
match from the FIRST schedule (teams fill in), and submits. The Mac worker downloads just that match window and posts
a frame. The member clicks the field corners and hives (existing calibration screen), then taps the 4 robots on the
match's start frame in R1, R2, B1, B2 order, and presses Start analysis. When done, the match opens in Match Review
with stats and the video plays with the model's boxes and ball arcs drawn over it.

**Why this priority**: It is the whole loop: real video → stats with no laptop CLI, and the first real video test.

**Independent Test**: Run `kscout worker` and the web app; submit one Berkeley YouTube match; finish calibration and
taps; Match Review shows per-team stats and the overlay on the 480p video.

**Acceptance Scenarios**:

1. **Given** a signed-in member and the worker running, **When** they submit a URL with one marked start, **Then** a job
   appears in Recent uploads as Queued, then Fetching, then Needs input within a few minutes.
2. **Given** a job in Needs input, **When** the member saves calibration and 4 taps per match and presses Start,
   **Then** the job goes Processing → Done and links to Match Review for that match.
3. **Given** a Done match, **When** Match Review opens on the live site (no local files), **Then** the 480p video plays
   with the overlay.
4. **Given** the worker is not running, **When** a job has waited in Fetching/Processing for more than 2 minutes with no
   heartbeat, **Then** the job page says "Mac worker offline".

---

### User Story 2 - Analyze an uploaded video file (Priority: P2)

Same flow, but the member chooses a video file (≤ 900 MB). It plays locally for marking while it uploads with a
progress bar. The worker downloads the upload and deletes it from cloud storage straight away.

**Why this priority**: Event-day scouts record on phones; uploads are their path.

**Independent Test**: Upload a ~300 MB phone clip, mark the start, finish the flow; Blob storage holds only the 480p
video afterwards.

**Acceptance Scenarios**:

1. **Given** a file over 900 MB or not a video, **When** chosen, **Then** it is refused with a reason before upload.
2. **Given** an upload in progress, **When** the member marks starts and submits, **Then** the job waits in Uploading
   and becomes Queued when the upload finishes.
3. **Given** the worker fetched the upload, **Then** the original blob is deleted.

---

### User Story 3 - Several matches from one stream (Priority: P3)

The member pastes a full event stream and marks several AUTO starts, each tagged with its match. One calibration
covers the whole job; robots are tapped per match. A failure in one match does not stop the others.

**Why this priority**: Streams carry a whole event's data; this turns one URL into many test matches.

**Independent Test**: Mark 3 matches in one stream; all 3 reach Done (or 2 Done + 1 Failed with a reason).

**Acceptance Scenarios**:

1. **Given** 3 marks, **Then** only 3 match windows are downloaded, not the whole stream.
2. **Given** one match errors during processing, **Then** that match shows Failed with the error and the job ends Done.

---

### User Story 4 - Keep storage on the free plan (Priority: P4)

Match Review has a Pin toggle. The worker keeps the newest 25 unpinned videos plus every pinned one and deletes
older cloud copies (the Mac keeps all originals).

**Why this priority**: Vercel Hobby Blob is capped at 1 GB; without pruning, uploads stop working.

**Independent Test**: With 26 unpinned videos, process one more; the oldest unpinned loses its video, pinned ones stay.

**Acceptance Scenarios**:

1. **Given** a pinned match, **When** pruning runs, **Then** its video is kept regardless of age.
2. **Given** a pruned match, **When** Match Review opens on the live site, **Then** stats show and the video area says
   the video was pruned.

### User Story 5 - See what the Mac is doing (Priority: P1, added 2026-12-09)

A member who submits a job must never sit on a bare "Queued for the Mac worker" without knowing whether anything is
happening. Every waiting screen shows an animated thinking orb, the step in progress ("Q12 · Tracking robots"),
a progress bar when the step has a real percentage, and whether the Mac worker is offline, busy with another job, or
on this one. The upload in Record keeps a plain bar, with a label added ("Uploading video · 42% · 120 / 290 MB").

**Independent test**: with the worker stopped, submit a job → the page says the worker isn't running right away. Start
the worker while another job runs → "Mac is busy with another job (1 ahead)". Then this job → orb + named steps +
a percentage during download and analysis.

**Acceptance Scenarios**:
1. **Given** no worker poll in 45 s, **When** a job is queued or waiting to process, **Then** the page says the Mac
   worker isn't running and when it was last seen.
2. **Given** the worker is on another job, **Then** the page says it's busy and how many jobs are ahead.
3. **Given** the worker is on this job, **Then** the page shows the orb, the current step, and a bar when known.
4. **Given** a status change (needs-input, done, failed, retry, start), **Then** no stale step text from the previous
   phase is shown.

### Edge Cases

- YouTube unavailable / private / age-restricted → job Failed with yt-dlp's message.
- Fewer than 4 robots on the field → member checks "fewer robots"; missing slots get no data (not zeros).
- A tap far from any detected robot → slot unbound and a `tap_unmatched` flag in Match Review.
- Camera moved mid-stream → member makes a new job for the later matches (one calibration per job).
- A match already processed (same event + match) → re-processing overwrites it (existing sync behavior).
- Worker restarts mid-job → the job resumes; finished steps are skipped (files already exist).
- Blob full → upload refused; the page says storage is full and to unpin videos.

## Requirements

### Functional Requirements

- **FR-001**: The Record page MUST accept a YouTube URL or a single video file (≤ 900 MB, `video/*`).
- **FR-002**: Members MUST mark one or more AUTO start times in a player and tag each with a match from the event's
  FIRST schedule; teams fill in from the schedule.
- **FR-003**: Submitting MUST create a team-scoped job visible in Record → Recent uploads and at `/record/[job]`.
- **FR-004**: The worker MUST download only each marked match window for YouTube sources.
- **FR-005**: The worker MUST delete an uploaded original from cloud storage after downloading it.
- **FR-006**: The job page MUST let the member calibrate once per job with the existing calibration screen and tap
  robots per match on the match's t=0 frame.
- **FR-007**: Processing MUST bind each tap to the nearest robot track at match start instead of the desktop window.
- **FR-008**: Each finished match MUST sync to the existing Match Review / Team data and get a 480p video in cloud
  storage that Match Review plays with its overlay.
- **FR-009**: A failure in one match MUST NOT fail other matches in the job; errors MUST be shown to the member.
- **FR-010**: The job page MUST show "Mac worker offline" when the worker heartbeat is older than 2 minutes on an
  active job.
- **FR-011**: Members MUST be able to pin a match video; the worker MUST keep the newest 25 unpinned videos plus all
  pinned ones and delete the rest from cloud storage.
- **FR-012**: Only members of the job's team MUST see or act on a job (auth-off laptop mode: everything open).

- **FR-013**: Every waiting state (queued, fetching, processing) MUST show the thinking orb, the current step, and a
  progress bar when a percentage is known (US5).
- **FR-014**: The job page MUST distinguish worker offline / busy with another job (with jobs ahead) / on this job,
  within one 45 s poll window, without revealing other teams' job details.
- **FR-015**: A failed progress write MUST NOT fail a job.

### Key Entities

- **Job**: one source (YouTube URL or upload) for one event, owned by a team, with a status
  (uploading, queued, fetching, needs-input, processing, done, failed), an error, a worker heartbeat, and a camera.
- **Job match**: one marked match in a job: start time, 4 teams, the start frame, the member's taps, its own status.
- **Match video**: the 480p video URL and pinned flag on an existing processed match.

## Success Criteria

- **SC-001**: A member gets stats for a YouTube match without touching the laptop CLI, in under 10 minutes of
  wall time for a 2.5-minute match (excluding their own clicking).
- **SC-002**: At least 5 real matches (Berkeley + home footage) run end to end before Saturday 2026-12-12.
- **SC-003**: Cloud storage stays under 1 GB with 25+ processed matches.
- **SC-004**: Every Done match on the live site plays its video with the overlay (unless pruned).

## Assumptions

- The worker is the team's Mac running `kscout worker`; jobs wait while it is off.
- Vercel Hobby Blob (never billed; capped at 1 GB storage). Storage calls sit behind one Python file and one upload
  route so moving to Cloudflare R2 later is local.
- Calibration and match timing rules are unchanged from 001 (`kscout/game.py`, `kscout/calib.py`).
- Automatic match-start detection, automatic corner detection, hand-count accuracy and health stats are out of scope.
