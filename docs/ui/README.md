# KalipScout UI screenshots

The live app in the spec 012 style (Arcade shapes × Fieldside lavender). Design boards:
https://claude.ai/artifact/TtYPfxP1mLgxgMCpmznE4b (G–W, v16).

Regenerate: in `web/`, run `GOOGLE_CLIENT_ID= npm run dev -- -p 3100`, then `node scripts/shots.mjs`.
It captures 1440×900 and 390×844@2x via headless Chrome. It fails on page-level horizontal overflow or a missing h1.
`SHOTS_OUT=dir` writes elsewhere and adds `-full.png` whole-page variants. Event screens use the built-in SAMPLE event,
so they need no network. Teams and Members need `DATABASE_URL` (without it they show the setup note, as here).

| # | Screen | Route | Desktop | Phone |
|---|---|---|---|---|
| 01 | Home | `/` | ![](desktop/01-home.png) | ![](phone/01-home.png) |
| 02 | Events | `/events` | ![](desktop/02-events.png) | ![](phone/02-events.png) |
| 03 | Event: Rankings | `/events/2026/SAMPLE` | ![](desktop/03-rankings.png) | ![](phone/03-rankings.png) |
| 04 | Event: Matches | `/events/2026/SAMPLE/matches` | ![](desktop/04-matches.png) | ![](phone/04-matches.png) |
| 05 | Event: Awards | `/events/2026/SAMPLE/awards` | ![](desktop/05-awards.png) | ![](phone/05-awards.png) |
| 06 | Event: Scout | `/events/2026/SAMPLE/scout` | ![](desktop/06-scout.png) | ![](phone/06-scout.png) |
| 07 | Event: Picklist | `/events/2026/SAMPLE/picklist` | ![](desktop/07-picklist.png) | ![](phone/07-picklist.png) |
| 08 | Event: Data check | `/events/2026/SAMPLE/data` | ![](desktop/08-datacheck.png) | ![](phone/08-datacheck.png) |
| 09 | Event: Team (sync) | `/events/2026/SAMPLE/sync` | ![](desktop/09-sync.png) | ![](phone/09-sync.png) |
| 10 | Team at event | `/events/2026/SAMPLE/team/8167` | ![](desktop/10-team-at-event.png) | ![](phone/10-team-at-event.png) |
| 11 | Match | `/events/2026/SAMPLE/match/Q1` | ![](desktop/11-match.png) | ![](phone/11-match.png) |
| 12 | Scout launcher | `/scout` | ![](desktop/12-scout-start.png) | ![](phone/12-scout-start.png) |
| 13 | Teams (vision) | `/teams` | ![](desktop/13-teams.png) | ![](phone/13-teams.png) |
| 14 | Team history | `/teams/23346` | ![](desktop/14-team-history.png) | ![](phone/14-team-history.png) |
| 15 | Record | `/record` | ![](desktop/15-record.png) | ![](phone/15-record.png) |
| 16 | Team members | `/space` | ![](desktop/16-members.png) | ![](phone/16-members.png) |

## Color rules
- Lavender `#C7B8FF` = primary action and data ink. EPA chips use a lavender ramp with dark text.
- Difficulty/schedule = green / orange / red. Win chance = red vs blue. Nothing else uses these.
- Event strength tiers are purple with icons: crown (Elite), bolt (Strong), dot (Average), sprout (Developing).
- Each award has its own color (`scout/lib/awards.ts` `awardLook`).
