# Progress: vision v2

## House rules for whoever continues this
- Stop if `~/.kalipscout-guard/STOP` exists. The watchdog (`~/.kalipscout-guard/guard.sh`, log beside it) ends everything at 9:30 AM on 2026-12-25.
- GPU work: Colab only, sessions named `kv2-a` / `kv2-b`. Set SSL_CERT_FILE to the colab tool's certifi bundle or `colab exec` fails.
- Local jobs: prefix with `~/.kalipscout-guard/quiet`, one heavy job at a time. The user asked for a quiet, cool, energy-efficient Mac.
- No deploy, no merge, no production DB writes, no sign-ups. Main's uncommitted changes stay untouched.
- Held back from training: Berkeley Q17, Q18, P1, plus the test videos listed in the benchmark once it exists.

## Facts checked on 2026-12-25
- FTCScout has official tips, leave and park for all 26 Berkeley matches: `bench/USCANOBEQ.json`.
- Points (manual TU15, Table 10-2): tip 20, ball left in the up cell at the end 2, leave 3, park 5. `game.POINTS` (pollen 2.5, nectar 5) is not from the manual.
- Cell opening 20 x 14 in, 12 in deep. Hive pivot axis 43.95 in above the tiles. Pollen 2.8 in, nectar 3.6 in across.
- Each cell has 4 AprilTags (36h11, 3.25 in, ids 30-45). 3D positions for both hive states: `~/Downloads/biobuzz_*.fmap`. The full 3D camera pose may be solvable from tags, field corners and hive corners.
- Berkeley videos: 1080p30, handheld. Shanghai: 720p25. Current models: round3 beats round4 (mAP50-95 0.799 vs 0.730 on 35 images).

## Log
