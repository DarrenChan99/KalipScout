# Research: 012 UI redesign

## R1. Token strategy
- **Decision**: values change once in `app/globals.css` `@theme static`; `scout/scout.css` vars become `var(--color-…)` aliases. Add `--color-primary`/`--color-on-primary`, `--font-display`, `--shadow-chunk`.
- **Rationale**: the palette is defined twice today; aliasing deletes a copy instead of editing two.
- **Alternatives**: edit both copies (drifts again); move scout to Tailwind (huge diff).

## R2. Primary color vs contrast
- **Decision**: new primary pair; migrate `.btn-primary`, `.ks` primary buttons, active tab, Record button to it. Grep `bg-action|btn-primary|var(--action)` (35 hits) and fix text color per site.
- **Rationale**: `#6E50FF` carries white text; `#C7B8FF` needs `#15112B`. Renaming in place would break every site at once.

## R3. Fonts
- **Decision**: `next/font/google` Lexend (500–800), Figtree (400–700), JetBrains Mono (400/700), exposed as `--font-display`, `--font-sans`, `--font-mono`; drop Geist.
- **Alternatives**: keep Geist for body (rejected: boards are Figtree).

## R4. Home in the shell
- **Decision**: move `app/page.tsx` to `app/(app)/page.tsx`. `/` is already public in `lib/authcore.ts`; Sidebar/TabBar have guest variants. Drop Home's DeepSpace (SpaceBackdrop already draws one); keep AlienShip + search.
- **Risk**: two `page.tsx` for `/` is a build error, so this is a move, not an add.

## R5. ASCII planet
- **Decision**: `components/ascii/Planet.tsx` renders 5 `<pre>` layers (3 planet shades, satellite body, panels) from the board's `planet(t)` function, driven by the existing ASCII animation helper (reduced motion = one frame, paused offscreen).

## R6. Event tab keys
- **Decision**: `useKeys` binds 1–7 to visible tabs in order (guests: 1–3). Skipped when focus is in input/textarea/select/contenteditable and when the Scout tab is open. Match scouting board uses letters only (QWERT…, P/M/J, ⇧, ⌘↵), so no digit clash anyway.

## R7. Tiers
- **Decision**: `tierIcon(tier)` in `scout/lib/sim.ts` returns the 24px path (crown/bolt/dot/sprout, from commit b4b2689). Colors: Elite `#E6DEFF` on `rgba(199,184,255,.22)` + `#B9A6FF` ring, Strong `#B5A3FF` on `rgba(132,102,255,.16)`, rest `#A1A1AA` on `#232328`. Replaces green `--tier-*`.

## R8. Award colors
- **Decision**: `awardLook` gains `color` (map in spec FR-6; fallback by tone: honor `#F59BFF`, robot `#7CC8FF`, people `#FF8FC1`, silver `#D3DAE6`). `Winner` → trophy icon + gold; `Finalist` → trophy + silver.
- **Alliance cards**: real result only. Source: FTCScout event awards (`Winner`/`Finalist`); before those land, the finals winner from playoff scores already fetched. No playoff simulation (out of scope).
- **Open**: Motivate peach / Design lime / Think sky sit near reserved difficulty and win-chance hues; kept because the user asked for distinct colors.

## R9. EPA chips
- **Decision**: `epaColor(pct)` returns a lavender ramp (`#5A4BA8` low → `#E6E0FF` high); `EpaNum` paints it as chip background with `#15112B` text. Callers that use it as plain text color (4) are switched to the chip.

## R10. Verification
- **Decision**: extend `scripts/shots.mjs` ROUTES to every in-scope route; run against `npm run dev` (:3100) with `GOOGLE_CLIENT_ID=` unset so the proxy is open. Event tabs use the sample event (`SAMPLE_CODE` in `scout/lib/sample.ts`). Pages that need DB rows (Members, Teams, job view) are shot in whatever state the dev DB gives and compared by structure.
