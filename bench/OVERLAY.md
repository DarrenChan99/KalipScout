# Scoreboard overlay as an answer key

`kscout/overlay.py` reads the official scoreboard graphic. `overlay_truth.json` holds the result for 25 videos (24 different matches, 12 events).

    python -m kscout.overlay VIDEO.mp4     # one JSON line; about 20 s for a 4 minute video

To score vision, use `hive_t` for tip times and `final_tips` for counts. `t` is when a person pressed the button.

## What the overlay shows

| On screen | Meaning | Evidence |
|---|---|---|
| House icon and number | Hive tips so far | Hive seen swinging for every count; totals match official results |
| `/4`, then `/7`, then a check | Tips needed for the next ranking point; not shown in playoffs | Manual Table 10-3 |
| Lock with a ball and number | Nectar still locked: 5 minus tips, never below 0 | 14,184 of 14,184 readings; manual G426 |
| Flower with two numbers (last 60 s) | Flower counts; which is which was not checked | Not read |
| Robot row, marks | Leave, upper team then lower team | Score adds up (3 each); FTCScout |
| P row, marks | Park at the end of AUTO, not the end of the match | Score adds up (5 each); FTCScout |
| Clock | Time left, rounded up. 2:30 to 2:00, then 0:08 to 0:01, then 2:00 to 0:00 | AUTO icon appears within 0.1 s of the computed start (4 videos) |

Live score = 20 x tips + 3 x leave + 5 x park in 31,402 of 32,132 readings with marks showing. The rest differ by foul, flower or garden points.

## How it works

1. Decode on the video chip at 5 pictures a second, scaled to 1280x720.
2. Find the rows where a red block, a white clock and a blue block line up. This handles top or bottom, and red or blue on the left.
3. Match digits against ten small templates. A doubtful digit gives no reading.
4. Each clock tick dates the match start. The median is used, and a video with a cut gives no start.
5. A new tip count must last 0.8 s. A lower one must last 3 s to count as a correction. None of these videos had one.
6. `hive_swings` finds swings in the picture without the overlay. It needs a still camera and a box around each hive. The boxes were picked by hand for these venues and are not saved in the repo.

`overlay_truth.json` was put together once by hand-run scripts from the reader's output, the swings, FTCScout and the results screens. There is no command that rebuilds it.

## Checks

- **Reading by eye:** 48 random frames from 8 videos at 8 events, read by an agent before seeing the program's output. All 414 values agreed (clock, scores, tips, nectar, marks), as did whether the overlay was showing. With no errors in 414, the true rate is probably under 1%.
- **Digit limits were tuned on stills from these same videos,** so expect a little worse on a new venue.
- **Official results (FTCScout), 15 matches, 30 alliances:** the overlay's auto and teleop tips match on 28. One operator missed a tip, and one overlay left the screen before a tip at the buzzer.
- **Results screens, 7 more matches:** hive points fit the tip count for all 14 alliances.
- **Same match, two uploads** (`OWhxMzci9P4`, `ZF7t8ZZcsHQ`): tip times agree within 0.2 s.
- `k-mSVM3Foos` and `zTEYuu9a0y4` have no outside result. Their hives were checked in the picture only.

## Delay

184 tips in 24 matches, overlay time minus `hive_t`:

| | Seconds |
|---|---|
| Median | 0.8 late |
| Middle 90% | 0.7 early to 2.7 late |
| Extremes | 1.6 early, 7.5 late |

- 36 of 184 were pressed before the hive was halfway over; 7 were more than 3 s late.
- It depends on the event: the Romania operator is usually early, Salk League about 1 to 2 s late.
- Allowing 1 s around `t` would fail a perfect detector on about 45% of tips.
- The camera picture runs 0.15 to 0.4 s behind the overlay clock in the three videos measured, using the field timer in the shot. `hive_t` includes that delay.

## Known errors in the "truth"

- **Flint playoff 9, blue (`Bz11dcEFGw8`):** a tip at 97.2 s is missing from both the overlay and the official result. Seven tips happened, six were scored. `final_tips` says seven.
- **Hawaii playoff 9, red (`l5GS25HqDsw`):** the operator missed the tip at 128.6 s; the official result has it.
- **Silicon Forest Q8, blue:** the overlay marks one robot as not leaving or parking, the official result credits both. `leave` and `auto_park` follow FTCScout; the overlay's own marks are in `overlay_marks`.

## Usable videos

All 24 videos listed for this task, plus `gudMYylSM-U` (Gilbert, Arizona). Limits:

- `2EDHhlj1vQk` starts 24 s into the match, so its start is negative. The count was still 0 then.
- `_QItZOVxcmI` and `cSFwRLj5Nj4` lose the overlay just before 0:00.
- `zTEYuu9a0y4` (from about 142 s) and `Y6uT5ziHRJY` (about 73 to 75 s) cut away from the field while the overlay stays up.
- `3w7IwduLGb8` is filmed from above and zooms out in the first second.

Not readable: the "League V" videos show the scoreboard only on a wall screen in the background.  Not checked: `kwYU2RU7V14` would not download (HTTP 403, one try).

Downloads: the July `yt-dlp` on the system path gets HTTP 403. The one in `.venv` works; a 403 there cleared on a second try.
