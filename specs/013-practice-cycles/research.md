# Research: spec 013

## Storage of runs
- **Decision**: a `practice` kind of the existing scouting `Entry` (localStorage + `/api/scout/sync`, `scout_doc` kind `entry`).
- **Rationale**: offline at the field, team-scoped already, tombstones/QR/file transfer for free, no migration (pushing any
  branch migrates prod Neon). The sync route stores entry data as opaque JSON; only the client guard `isEntry` limits kinds.
- **Alternatives**: new `practice_run` table + API (needs a migration and an offline queue); device-only (no sharing).

## What is stored
- **Decision**: raw taps `[t, k]` with k ∈ `m` made, `x` missed, `t` tip, `u` undo-auto-tip, plus settings.
- **Rationale**: re-scoring with new rules needs no data migration; vision shots can be fed to the same `derive()` later.

## Clock and audio
- **Decision**: clock = `base + (now − t0 − pausedMs)/1000` from `performance.now()`; render only when the shown text changes.
  Audio is one `<audio>` element for the team's track; match 0:00 = 4.0 s into the file (measured with ffmpeg
  silencedetect: beeps at 1/2/3 s, start 4 s, auto end 34 s, teleop countdown 39–41 s, teleop 42 s, 1:00-left 102 s,
  endgame 142 s, end 162 s). Start seeks to `start − 3.1 + 4.0`, so the track's own 3·2·1 plays under the visual
  countdown. Resume re-seeks to the clock, so drift can't build up.
- **Rationale**: timestamps survive throttled/background tabs; a single seekable file keeps cues exactly where FIRST's
  sound design put them. iOS only allows `play()` inside a gesture, and Start/Resume are gestures.
- **Alternatives**: WebAudio synthesized cues (licence-free fallback; not needed while the team supplies the track).

## Keeping the phone awake
- **Decision**: `navigator.wakeLock.request('screen')` while a run is going, released on stop/pause; ignore failures.

## Effects
- **Decision**: CSS keyframes for shake/flash/pulse/ring/pop, WAAPI (`element.animate`) for ball flight and ASCII sparks,
  `document.startViewTransition` for Start→MADE, the existing `Scramble` component for "Run saved",
  `navigator.vibrate(10)` for Android haptics. Everything checks `prefers-reduced-motion`.
- **Rationale**: no animation library in the repo; these are short, fire-and-forget, never gesture-driven.

## ASCII hive
- **Decision**: a new `ascii.rest` piece (`web/components/ascii/hive.ts`) mounted on a canvas like `DeepSpace`: a
  honeycomb that fills one cell at a time, flashes and resets at 8, with a bee orbiting and a dotted trail.
- **Rationale**: matches the app's rule (ASCII only as small animated visuals, drawn fresh in the app palette, ideas
  credited, as `ambient.ts` does with ascii-magic-art pieces). ascii-magic-art's `bee-flight` (MIT) is a full blue-sky
  meadow that clashes with the lavender theme; its bee motion is the inspiration.

## Drivers list
- **Decision**: drivers already used in the team's practice entries, plus names typed into "+ Add driver".
- **Rationale**: team-shared for free through sync, no new storage.
