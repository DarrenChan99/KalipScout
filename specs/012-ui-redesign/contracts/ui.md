# UI contract: 012 UI redesign

What other code (and the user) can rely on after this pass.

- **Routes unchanged**: `/`, `/events`, `/events/[season]/[code]/[tab]/…`, `/scout`, `/teams`, `/teams/[n]`, `/record`, `/record/[job]`, `/space`. Legacy routes untouched.
- **Gating unchanged**: guests see Rankings, Matches, Awards (if `hasAwards()`); role checks as today.
- **Keyboard**: event tabs 1–7 (not in inputs, not on the Scout tab); Scout form keys QWERT/ASDFG/ZXCV unchanged; Refresh `R` where the board shows it.
- **Shared helpers** (signatures stable, outputs new):
  - `epaColor(pct: number): string` → lavender ramp. `EpaNum` renders a chip.
  - `tierOf(pct)` unchanged; new `tierIcon(tier): string` (SVG path d).
  - `awardLook(type) → { icon, tone, color }` (color added).
  - `PillOrb`, `WorkingPanel` unchanged API (still `thinking-orbs`).
- **Color semantics**: green/orange/red only for difficulty and warnings; red vs blue only for alliances/win chance; awards have their own colors; everything else lavender.
