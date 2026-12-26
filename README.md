<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/banner-dark.png">
    <img src="docs/img/banner-light.png" alt="KalipScout. Scout the event. Know who to pick. A little purple robot with a clipboard watches two robots beside a bar chart." width="100%">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-4d5965" alt="AGPL 3.0 license"></a>
  <img src="https://img.shields.io/badge/FTC-23346%20Kalipso-6b3fb5" alt="FTC team 23346 Kalipso">
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> ·
  <a href="#first-use">First use</a> ·
  <a href="#what-it-cant-do">What it can't do</a> ·
  <a href="docs/pipeline.md">Setup in detail</a>
</p>

KalipScout is *FIRST* Tech Challenge scouting in your browser: team ratings and match predictions, match and pit forms for your scouts, a picklist, practice timing, and an early tool that counts shots from match video.

<img src="docs/img/rankings.webp" alt="Rankings for a made-up event: the favorite team, prediction accuracy, the next match, and a table of teams by rating." width="100%">

The real page with the built-in sample event. Its teams and scores are made up.

> [!WARNING]
> **It is built around our team.** "23346" and Northern California defaults are written into parts of the app. To run it for your team, expect to change code.

## What you get

<table>
<tr>
<td width="50%" valign="top"><img src="docs/img/scouting.webp" alt="The demo scouting form: match, robot position, and yes or no buttons with keyboard keys" width="100%"><h3>Scouting forms</h3><p>Match and pit forms, with keyboard shortcuts. Assign robots to scouts. Entries are kept on the device and sent when it is back online.</p></td>
<td width="50%" valign="top"><img src="docs/img/match.webp" alt="One made-up match: each alliance's chance to win, predicted score and who brings the points" width="100%"><h3>Predictions</h3><p>Each team gets a rating from match results. Each match gets a predicted score and a chance to win.</p></td>
</tr>
</table>

There is also a picklist, a data check, team history, award chances, a practice-run timer, and video analysis.

## Install

You need [Git](https://git-scm.com/), [Node](https://nodejs.org/) 22.18 or newer, [uv](https://docs.astral.sh/uv/), PostgreSQL, ffmpeg and deno. These commands are for a Mac.

```bash
brew install ffmpeg deno postgresql@17
brew services start postgresql@17
createdb kscout

git clone https://github.com/DarrenChan99/KalipScout
cd KalipScout
uv sync
cp .env.example .env
```

If `createdb` is not found, use `$(brew --prefix postgresql@17)/bin/createdb kscout`.

In `.env`, check that `DATABASE_URL` points at your database. To play match videos in the app, set `KSCOUT_ROOT` to the full path of this folder. Then:

```bash
uv run kscout migrate
cp .env web/.env.local
cd web
npm ci
npm run dev
```

Open http://localhost:3100.

> [!CAUTION]
> With no Google sign-in set up, only this computer can open the app. Phones and other laptops can't. To let your team in, [set up sign-in](docs/google-sign-in.md).
>
> `ALLOW_NETWORK_WITHOUT_SIGN_IN=1` in `web/.env.local` skips that. Then **anyone who can reach the server can read and change your team's data**, so never use it on shared Wi-Fi or online.

To show real events you need free [FTC Events API](https://ftc-events.firstinspires.org/services/API) access. Put `FTC_API_USER` and `FTC_API_KEY` in `web/.env.local`. Never commit that file. Without them, Events and Record tell you which setting is missing.

## First use

No keys needed for these two:

1. Open http://localhost:3100/events/2026/SAMPLE to see a made-up qualifier.
2. Open http://localhost:3100/scout/demo and try the scouting forms. Nothing you save there is sent to a team.

With API keys, open **Events**, pick yours, and use **Scout** and **Picklist**.

## Video analysis

You film a match from the stands, mark when auto starts, and tap each robot. The tool tracks robots and balls and guesses shots and hive tips. Steps are in [setup in detail](docs/pipeline.md).

Treat it as experimental:

- The trained detector is not in this repository. Without it the tool falls back to color and motion for balls.
- How accurate the counts are is unknown. Check them against a hand count with `kscout score`.

## What it can't do

- Set itself up for your team. Some team and region values are in the code.
- Show real events without API keys.
- Open a page with no connection to your server.
- Light mode. The app is dark only.

## Tested on

On 2026-12-25, from a fresh clone of `main` (3793391), on macOS with Node 24.11, Python 3.12 and PostgreSQL 17:

- Install, `kscout migrate` and `npm run dev` work. The database ran from a temporary folder, not `brew services`.
- `uv run pytest`: 38 pass.
- In `web/`: `npm test` 87 pass, `npm run typecheck` and `npm run build` pass.
- The sample event and demo scouting load.

After that, the sign-in and missing-key changes were checked the same day: `npm test` 89 pass, type check and build pass. With no sign-in, another address on the network could not connect. With a made-up Google client ID, signed-out requests were refused as before.

Not tried: real event data, Google sign-in, deploying, phones, the video tool on real video, Windows, Linux.

## Help out

```bash
uv run pytest
cd web && npm test && npm run typecheck
```

`web/` is the site, `kscout/` is the video tool, `db/schema.sql` is the database. The look is described in [DESIGN.md](DESIGN.md).

Licensed under [AGPL-3.0](LICENSE). Credits for the rating model are in [DESIGN.md](DESIGN.md).

---

<p align="center">
  Made by FTC team 23346, Kalipso.<br>
  <sub>Not affiliated with <i>FIRST</i>, FTCScout or Google.</sub>
</p>
