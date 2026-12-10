# KalipScout design system

Tokens live in `web/app/globals.css` (`@theme static`). This file is the why; the CSS is the what.

## Principles
1. **Data carries the screen.** The chart or the number is the hero; chrome recedes.
2. **One meaning per hue.** A color never means two things anywhere in the app.
3. **Never color alone.** Every colored meaning also has a label, sign (▲▼ ±) or shape.
4. **Quiet by default.** Dark graphite canvas, hairline cards, motion only on interaction.

## Color
| Job | Tokens | Rule |
|---|---|---|
| Alliance identity | `red #F2555A`, `blue #3B9EFF` | Only alliance chips, win-prob split, alliance columns. **Never good/bad.** |
| Performance (diverging) | `good #3DD68C` → `good-muted` → `neutral` → `bad-muted` → `bad #FF8A3D` | "Bad" is orange, never red. Always paired with ▲▼ or ±. |
| Status | Queued gray · Processing violet · Done green · Needs-review amber `#F5B83D` | Pills only (`pill-*`). Amber is reserved for status and is **not** in the diverging scale. |
| Action | violet `#6E50FF` | Buttons, links, selection. Interactive only. |
| Data ink | `data #8E75FF`, `lavender #C9BFFF` | Non-semantic series (auto/teleop, magnitude bars, sparklines). Same violet family as action but lighter; never on a control. |
| Tiers | `tier-elite #A7F3CB` · `strong #5BE3A1` · `average #2FA36B` · `developing #1F6B47` | One green ordinal ramp by **season-wide** EPA percentile (Elite top 5%, Strong ≥75, Average ≥40, Developing). Always shown with the tier name. (Mockups use event-relative percentiles until EPA is ported.) |
| Kind of work or award | `robot #62D0D6` · `people #F29BD0` · `honor #F0DC9A` · `silver #C9CBD6` | Cyan: the robot (pit scouting; Think, Design, Innovate, Control). Pink: people (assignments; Connect, Reach, Sustain, Motivate, Promote, Dean's List, Compass). Pale gold: Inspire and Winning Alliance. Silver: the rest. Match scouting is violet. Always next to an icon and a label. Pale gold sits near the review amber: never on a status pill. |

Validated with the dataviz validator against card `#131319` in dark mode:
- alliance pair: all checks pass (CVD ΔE 24.3, normal-vision ΔE 33.0)
- diverging poles green/orange: CVD ΔE 8.5, normal-vision ΔE 26.8. The validator's categorical lightness-band check fails, which doesn't apply to two signed poles.
- tier ramp: ordinal checks pass (monotone L, single hue)

Amber and orange together failed the normal-vision floor (ΔE 10.9). That is why amber is out of the diverging scale.

Surfaces are graphite: the violet canvas with its chroma dropped (`canvas #0B0B10`, `card #131319`, `raised #1C1C25`).

## Type
Geist for UI and Geist Mono for every number (`.num`: tabular figures). Hierarchy comes from size plus weight; tracking is set per size.
- Large title: 34/700, −0.02em (phone); 28/600 (desktop)
- Section: 15/600
- Body: 14/400; label: 12/400 `text-label`
- Hero number: 40–56/600 mono

## Icons
`web/components/Icon.tsx`: 24px grid, 1.7 stroke, round joins, `currentColor`. Decorative, so always beside a text label. Award icons are picked in `web/scout/lib/awards.ts`.

Keyboard shortcuts print on the control they press (`<kbd>`), only on devices with a mouse. Form fields get keys by phase: auto Q W E, teleop A S D, endgame Z X C (`web/scout/lib/keys.ts`).

## Charts (hand-drawn SVG, no chart library)
Thin marks, 2px lines, 4px rounded bar ends at the baseline, 2px surface gap between stacked segments. Values in text ink, never series color.
- **Win-prob split bar:** red left, blue right, percentages at both ends.
- **Auto/teleop stacked bar:** lavender auto + data teleop, shared scale per view.
- **Score distribution:** two gaussians N(EPA sum, a·EPA^p), mean marked and labeled ±σ.
- **Mini columns:** a team's alliance scores in played matches.
- **Probability bar:** a thin magnitude bar plus the number.
- **Award chances:** whole percentages with a probability bar, or "Too close to call" where history can't tell teams apart.
- **Field heatmap / auto path:** `web/components/Field.tsx`.

Every chart gets a `<title>`/aria-label; hover tooltips come with the working build.

## Layout
- **Desktop (≥768px):** 240px sidebar plus content up to 1280px.
- **Phone:** 5-tab bottom bar (Events · Teams · **Record** · Album · Team), Record raised in the center; large titles; bottom sheets instead of modals.
- 16px side gutters on phone. No horizontal page scroll at 390px.

## Materials and motion
- `.glass`: translucent sticky headers and the tab bar (`backdrop-filter`). Falls back to solid under `prefers-reduced-transparency`.
- `.pressable`: scale 0.97 on pointer-down.
- Springs are critically damped (`--ease-out`). Sheets use `--ease-sheet`.
- `prefers-reduced-motion`: transitions off.

## Signature
The field panel (`Field.tsx`): audience at the bottom, red on the left, hives as outlined blocks, robots as 18px rounded markers with mono labels.

## Credits
EPA model and win probability ported from [statcube](https://github.com/kleongf/statcube) by kleongf.
