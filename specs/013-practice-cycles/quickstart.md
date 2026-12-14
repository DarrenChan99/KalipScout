# Quickstart: validate spec 013

## Checks
```bash
cd web
npm test            # includes tests/practice.test.ts (SC-2)
npm run typecheck   # SC-5
npm run dev         # http://localhost:3100
```

## Scenarios
1. **Live run (SC-1)**: sign in, Team → Practice → New run. Full, Practice, pick a driver, 12.9 V, Start. A full-screen
   3·2·1 shows on the beeps; at 0:00 the start sound plays and the clock reads 0:30 AUTO. Tap MADE ×3, MISSED ×1: the
   volley card shows 3/4. Pause 5 s, Resume: audio and clock carry on together. Stop: "Run saved" with KPIs.
2. **Tips (SC-2)**: tap MADE 8 times: "Tip 1 logged" toast, hive bar flashes, sparks fly. Undo tip: bar back to 8/8.
3. **Teleop / Auto / Free**: Teleop counts down into 2:00; Auto stops itself after 0:30 and the buzzer; Free counts up
   with no sound.
4. **Menu**: ⋯ → rename, change driver, toggle sounds, Discard → asks once → back to the start screen, nothing saved.
5. **Run page (SC-4)**: open the saved run at 390 px wide: finding sentence, KPIs with ▲▼, shot timeline with tip bands;
   Compare tab shows the pace chart. No sideways scroll.
6. **List and sync (SC-3)**: on a second signed-in device of the same team the run appears in Team → Practice within
   10 s; a different team never sees it; no event page or team stat changes.
7. **Keys**: on a laptop, ↑ ↓ T Z Space drive the live screen.
