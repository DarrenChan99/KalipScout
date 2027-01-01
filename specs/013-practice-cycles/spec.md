# Spec 013: Practice scouting with volleys, cycles and tips

**Branch**: `013-practice-cycles` | **Date**: 2026-12-13 | **Status**: design approved in chat across three rounds of
drafts (https://claude.ai/artifact/5MZYJH49yvHr9ecHb8RQtj, files in git-excluded `.design-drafts/practice/`).

## Why

KalipScout suits competition scouting, but a team practising on its own field has nowhere to log what its robot does.
"Cycle time" today is one number typed into pit scouting. Averages hide what matters: a team that cycles every 9 s
±0.5 s is far better drilled than one averaging 9 s with 4 s swings. The team wants to tap live from a phone or laptop
during practice, then see the run's flow over the match and compare it with earlier runs. Automatic cycles from video
(vision) come later and must feed the same maths.

## Terms

- **Volley**: balls shot in one trip, taps less than 3 s apart. Volley time = first shot to the next volley's first shot.
- **Short volley**: fewer than 3 balls shot. Kept and shown, left out of medians and spread.
- **Tip**: the hive flips. **Cycle**: tip to tip. Cycle time = time between tips.
- **Run**: one practice session of one robot (Full, Auto, Teleop or Free).

## User stories

- **US1 (P1) Tap a live run.** On Team → Practice → New run, pick match type (Full 2:30 · Auto 0:30 · Teleop 2:00 ·
  Free), Practice or Scrim, driver, battery voltage (optional), name the run, press Start. Timed runs show a full-screen
  3 · 2 · 1 on the match track's beeps, then play the track in sync with the clock. MADE (top) and MISSED (bottom) are
  big stacked buttons, one tap per ball. TIP logs each hive tip by hand; the
  tip count and balls since the last tip show beside it. Pause pauses clock and audio. Stop (or the clock reaching the end) saves the run. Works on phone and laptop
  (keys: ↑/M made, ↓/X missed, T tip, Z or ⌘Z undo, Space pause).
- **US2 (P1) See the run.** The run page shows the finding as a sentence, KPIs (tips, median volley time, spread,
  accuracy, made per volley) with ▲▼ against the median of the team's previous five runs, and the shot timeline:
  every ball at its true time (filled made, ✕-ring missed), shaded tip-to-tip bands with cycle seconds on top, long
  gaps flagged. A Compare tab shows the pace chart: balls made over the match, today vs the best earlier run vs older.
- **US3 (P2) Compare runs.** Team → Practice lists every run newest first as a report: shot strip, tips, volley-gap
  range (middle half + median), made per volley, accuracy, best per column in green; filter by driver and session.
  Rows become cards on a phone.
- **US4 (P2) Run menu.** A ⋯ menu during a run: rename, undo last change, match sounds on/off, change session,
  driver or battery, discard (asks once more). The run page can rename and delete.
- **US5 (P3) Delight.** Ball flight into the volley row on MADE, shake on MISSED, ASCII sparks + flash on a tip,
  "on pace ×N" streak chip, draining ring on the countdown, amber pulse in a phase's last 10 s, Start→MADE morph,
  "Run saved" scramble, haptic tick (Android), and a small animated ASCII hive + bee on the start screen. All off under
  reduced motion.

## Requirements

- **FR-1** A run is stored as raw taps `[t, kind]` (t = match seconds, pause-adjusted) plus its settings. Volleys,
  tips, cycles, streaks and stats are derived by one pure function; changing the 3 s gap or the 8-ball rule re-scores
  every stored run.
- **FR-2** Volley grouping: a made/missed tap more than 3 s after the previous tap starts a new volley.
- **FR-3** Tips: by hand only, one per TIP tap (entries with `handTips`). Runs saved before that keep the old rule:
  auto at 8 made since the last tip (made balls carry over past 8 by resetting at exactly 8). A manual
  TIP resets the count to 0. A manual TIP within 3 s after an auto tip is the same tip. "Undo tip" removes the last
  auto tip and restores the count.
- **FR-4** Medians/spread use gaps that start at a non-short volley and do not cross the auto→teleop transition.
  Spread = half the interquartile range. Streak = trailing gaps within 15% of the run's median gap (shown from 2).
- **FR-5** Timing comes from `web/lib/game.ts` (auto 0–30, transition 30–38, teleop 38–158). Full starts at 0, Teleop
  at 38, Auto ends at 30. Free counts up with no audio. Timed runs start 3.1 s before their start time (countdown);
  taps are ignored during the countdown. The clock is computed from timestamps, not ticks, and the screen is kept
  awake while running (Wake Lock, where supported).
- **FR-6** Match audio is the team's match track (`web/public/sounds/match.mp3`; match 0:00 = 4.0 s into the file).
  Start seeks to `start − 3.1 + 4.0`; resume re-seeks to the clock; pause pauses it. Auto runs let the auto-end
  buzzer finish, then stop the audio.
- **FR-7** Runs are scouting entries of kind `practice` in the existing scouting store: saved on the device first,
  synced through `/api/scout/sync` to the signed-in team only. No new table, no migration.
- **FR-8** Practice entries never reach event views, team stats or scouting EPA (event `PRACTICE`; every existing
  consumer that assumes match/pit must skip them).
- **FR-9** Driver choices are the drivers used in the team's earlier runs plus any name added in the form.
- **FR-10** Discard (live) and Delete (run page) remove the run as a tombstone so it syncs.
- **FR-11** ASCII art is decorative only: a small animated hive + bee piece drawn fresh in the app palette
  (inspired by ascii-magic-art's bee-flight, MIT) and ASCII sparks on tips.

## Out of scope

Share live / a second phone scoring robot 2; 2 robots on one phone; tournament sessions; fouls; locking settings
during a run; automatic cycles from vision (sub-project C, later, same derive function); confetti on a personal best.

## Success

- SC-1 A Full run tapped on a phone shows the countdown on the beeps, auto starts on the start sound, and the clock
  matches the track within 0.3 s after a pause/resume.
- SC-2 Taps 1, 1.4(miss), 1.8, 9(miss), 20 derive volleys 2/3, 0/1, 1/1; 8 made in a row log one tip; Undo tip
  restores the count to 8 (unit tests).
- SC-3 A run saved on one signed-in device appears on a teammate's device within one poll (10 s) and never on another
  team's; it never appears in any event view or team stat.
- SC-4 The run page and the Practice list render at 390 px with no horizontal page scroll.
- SC-5 `npm test` and `npm run typecheck` pass.
