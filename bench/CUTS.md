# Streams that switch cameras: what was measured, 2026-12-25

Code: `kscout/cuts.py`. Pictures compared twice a second, 640 px wide, scoreboard rows blanked.

## How common
From preview pictures 10 s apart, so short inserts are missed and the counts are a lower bound.

| Stream | Matches that change camera | Changes per changing match, median / most |
|---|---|---|
| Utah USUTSAQ | 31 of 39 | 3 / 6 |
| Romania ROB1M3 | 17 of 20 | 4 / 9 |
| Brazil BRREQ | 8 of 11 | 3 / 6 |
| Netherlands NLVEQ | 2 of 26 (dropouts) | |
| CAONTOQ1, uCS9, Xm6e, Ot50 | 0 of 160 | |

## Tips, red / blue, against the official count
| Match | Before | After | Official | Scoreboard in the video |
|---|---|---|---|---|
| Utah Q20 | 6 / 5 | 3 / 0 | 4 / 0 | 4 / 0 |
| Utah M10 | field not found | 5 / 3 | 5 / 3 | 5 / 3 |
| Brazil M2 | field not found | 4 / 2 | 4 / 2 | 4 / 1 |
| Brazil M6 | field not found | 4 / 3 | 5 / 3 | 4 / 3 |
| Brazil Q14 | 7 / 3 | 5 / 1 | 5 / 1 | 5 / 1 |
| Romania Q1 | 1 / 2 | 1 / 2 | 1 / 2 | 1 / 2 |
| Romania Q16 | 3 / 11 | 1 / 9 | 1 / 11 | 1 / 11 |

The thresholds were set while looking at these seven matches, so expect somewhat worse on new ones.

## Thresholds
- `SAME` 15: shared background points that make two neighbouring pictures one camera.
- `AGAIN` 40: needed to call a later shot the same camera again. Crowd shots reached about 16.
- `BLANK` 50: a "No signal" picture has about 10 points, the poorest real one 193.
- `WEAK` 0.2: field fits with under a fifth of the camera's usual points are dropped. Romania Q16 had false tips from 27 against about 320.

## "Check the field": tips against the scoreboard
`cuts.doubt` on saved tracks, no video read again. Boards of the five new matches come from single frames near the buzzer.

| Tracks | With a scoreboard | Fires on |
|---|---|---|
| The 42 | 25 | Bz11dcEFGw8 (7 blue, board 6) and l5GS25HqDsw (6 red, board 5): the scorer missed a tip, the field is right |
| 5 unseen matches | 5 | CAONTOQ1 Q12 and Q20: the field is wrong. Quiet on the 3 right ones |
| Older tracks of the 42 | 25 | the two above and OWhxMzci9P4 (13 red, board 16), which was wrong then |
| The 7 camera-switching matches | 7 | none |

- Too few tips are not reported when a part of the match was not seen. Too many always are.
- Tips in the last 8 s of the scoreboard are not held against it, as the scorekeeper may not have pressed yet. A false tip there goes unnoticed (Utah Q20 before camera switching was handled).
- Equal counts at the wrong times go unnoticed, as does a match with no tips at all.
- Hives outside the picture were tried and dropped: o4KXMoj3d74, efinGCPc3J0 and EFLYcMxrTOM have 45 to 55% of a hive outside and are right, CAONTOQ1 has at most 5% and is wrong, because the model slides into the picture.

## Not measured
- Balls and robots on the six matches other than Q20: they need new detections on a GPU.
- `BLANK`, the rule for changes after the buzzer and the rule for cameras with few robots came after the last video run. They have unit tests, and Q20 was rebuilt from stored detections, but the videos were not run again.
