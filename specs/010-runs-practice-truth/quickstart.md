# Quickstart: verify 010

**Automated**: `cd web && npm test` (overlay, practice parsing, robotRows parity with Python, truth scoring) and
`npm run typecheck`.

**Migration** (safe to re-run): apply `db/schema.sql` twice in `BEGIN … ROLLBACK`; every `vision_match` gets one
`vision_run`, flags get `run_id`, the second apply adds nothing. Checked against Neon (rolled back) and a fresh local
Postgres.

**By hand, after deploy and a worker restart**
1. Match Review on a moving robot: pause at a few frames; the box sits on the robot (US1).
2. Record → "Practice video (no event)" → choose a video, Mark AUTO start, 2 robots, no numbers → calibrate, tap R1 and
   R2 → process. The session appears under PRACTICE in `/vision`; `vision_robot_match` has no PRACTICE rows (US2).
3. Match Review → name the session and the run, then Re-process. The job page shows it; when done, the Run picker has
   two runs. Pick the old one, Make current: team stats follow (US3).
4. Start tapping at 0.25×, S/M per ball for ~30 s. The score table fills in for every run; click a miss to seek (US4).
