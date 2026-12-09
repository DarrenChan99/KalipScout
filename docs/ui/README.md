# KalipScout UI mockups

Real Next.js routes (`web/app/(app)/…`) on fixture data. Regenerate with `npm run dev` in `web/`, then
`node scripts/shots.mjs` (screenshots at 1440×900 and 390×844@2x via CDP; fails on horizontal overflow).

Fixture: NorCal Berkeley QT (USCANOBEQ, real FTCScout data) cut after Q10, so 9 quals are "upcoming".
EPA stand-in = FTCScout full-event OPR (leaks later matches into predictions; replaced by the statcube EPA port).
Win probability = ported statcube model with 2025 σ params. Rank odds = 4,000-run Monte Carlo of the remaining quals.

## Gate B: direction-setting screens

| # | Screen | Route | Desktop | Phone |
|---|---|---|---|---|
| 03 | Event: Favorites | `/events/2026/USCANOBEQ` | ![](desktop/03-event-favorites.png) | ![](phone/03-event-favorites.png) |
| 06 | Match odds | `/events/2026/USCANOBEQ/match/Q11` | ![](desktop/06-match-odds.png) | ![](phone/06-match-odds.png) |
| 10 | Record | `/record` | ![](desktop/10-record.png) | ![](phone/10-record.png) |

Full-length (whole page, for review): [desktop 03](desktop/03-event-favorites-full.png) · [phone 03](phone/03-event-favorites-full.png) · [phone 06](phone/06-match-odds-full.png) · [phone 10](phone/10-record-full.png)

### Interaction notes
- **03 Favorites:** teams ranked by EPA, each with a tier pill (one green ramp, always labeled). Auto/teleop are stacked on a shared scale. Form shows the alliance scores so far plus W–L. Now → predicted rank, with ▲ green / ▼ orange. P(top 4) is a bar plus a number. Phone swaps the table for cards. Tapping a row (later) opens the team profile.
- **06 Match odds:** the hero is the split bar plus big percentages; the favored side is full strength and the other is dimmed. Two gaussians show predicted score ± σ. "Who brings the points" splits each team's EPA. Vision stats has an empty state with a deep link to Record pre-tagged with the match (`/record?event=…&match=15` tags Q15; the default is the next unplayed match). A played match shows a "✓ Predicted / ✗ Upset" pill.
- **10 Record:** Match / Solo run toggle. The viewfinder guide matches the Saturday low side-angle tripod: a trapezoid with four corner targets. "Record match" opens the native camera on phone (`capture="environment"`); "Choose video" opens the file picker. Tags are pre-filled from the schedule. Recent uploads come from `lib/fixtures/album.ts` (fake team space and runs, shaped like the planned `team_space`/`run` tables) and show progress → Processing → Done.

### Color rules (DESIGN.md)
- Red and azure mean alliance only.
- Green ▲ / orange ▼ mean performance, and always come with a sign.
- Amber means Needs review (status) only.
- Violet means action.
- Lavender/violet is data ink.
