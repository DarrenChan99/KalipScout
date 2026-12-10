# Award Predictor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each team's chance of winning a judged award, and which one, at any NorCal event.

**Architecture:** A Python script, run once a season, fits weights on FTCScout history and writes one JSON file. A pure TypeScript model turns that file, this season's live results and an event's team list into chances. An Awards tab and the team history page show them.

**Tech Stack:** Next 16, React 19, TypeScript, `node --test`; Python 3.12 with numpy and scipy, run by `uv` (script only).

**Spec:** `specs/008-award-predictor/spec.md`

## Global Constraints

- No new app dependencies, database tables or server routes.
- Never request or store `personName` from FTCScout.
- A prediction uses only events whose `start` is before the target event's `start`.
- Awards, in draw order: `Inspire, Think, Connect, Innovate, Control, Design, Reach, Sustain` (`Motivate` too, in seasons that gave it).
- History: placement 1/2/3 counts 1/0.5/0.25; multiply by 0.5 per season back.
- 2,000 simulations, seeded by `${season}/${code}`. Cache 6 hours.
- "Too close to call" unless `n >= 30` and `top3 >= 1.5 * random3`.
- Award events: type `Qualifier`, `LeagueTournament` or `Championship`, code starting `USCANO`.
- Run `npm` commands from `web/`. Build with `npx next build`; `npm run build` runs a database migration.
- `awardModel.ts` is imported by `node --test`, so it must not use `@/` imports.

## Review Focus

1. **The same event is in both the JSON and the live results** (season rollover): count it once, live copy wins. Task 3.
2. **The browser cache is corrupt, or storage is blocked:** fetch again, never crash the tab. Task 3.
3. **A new award appears mid-season with no fitted weights:** use the shared weights, mark it too close to call. Task 2.
4. **A team appears twice in the team list:** one row, chances not doubled. Task 2.
5. **Someone opens `/awards` by link on an event where the tab is hidden:** explain why, not a blank page. Task 4.

## Before starting

The icon and keybind work on `007-icons-keybinds` is uncommitted and Task 4 needs its icons. Commit it there, then branch `008-award-predictor` from it.

## Files

| File | Job |
|---|---|
| `web/scripts/awards_fit.py` (new) | Download, fit, backtest, write the two JSON files |
| `web/scout/lib/awardHistory.json` (generated) | Past events, weights, backtest results |
| `web/tests/fixtures/awards-parity.json` (generated) | One event's odds from Python, for the TypeScript test |
| `web/scout/lib/awardModel.ts` (new) | Pure prediction |
| `web/scout/lib/awardData.ts` (new) | Loading and cache |
| `web/scout/views/Awards.tsx` (new) | Event tab, and the line used on the team history page |
| `web/scout/EventApp.tsx`, `web/scout/views/TeamHistory.tsx`, `web/scout/scout.css` | Wire in and style |

---

### Task 1: Fit script and data file

**Files:** Create `web/scripts/awards_fit.py`; generates `web/scout/lib/awardHistory.json` and `web/tests/fixtures/awards-parity.json`.

**Interfaces:**
- Produces `awards.json`:

```ts
{ fitted: string,                                   // YYYY-MM-DD
  weights: { shared: number[6], dev: Record<Award, number[6]> },
  backtest: Record<Award, { n: number, top3: number, random3: number }>,
  events: { season: number, code: string, start: string, type: string,
            teams: number[], awards: [type: string, placement: number, team: number][] }[] }  // seasons before the current one
```

- Produces `awards-parity.json`: `{ season, code, odds: Record<Award, Record<team, number>> }` for the latest event in `awards.json`, before simulation.
- **Feature order** (Task 2 must match), with every sum over earlier events only and decayed by season:
  `[log1p(own award), log1p(all judged), log1p(Inspire), all judged / (events attended + 2), log1p(this season's judged, undecayed), 1 if never seen else 0]`

- [ ] **Step 1: Write `selfcheck()` first.** Runs after the backtest; the script exits 1 and writes nothing if any fails:

```python
assert auc_any >= 0.75                                   # SC-1
assert backtest["Inspire"]["top3"] >= 0.55               # SC-1
for said, happened, n in bins:                           # SC-2; bin edges 0,.2,.3,.4,.5,.65,.8,1
    assert n < 40 or abs(said - happened) <= 0.10
assert not any("personName" in q for q in queries)       # FR-10
```

- [ ] **Step 2: Download.** `main(current_season: int)`, seasons 2021 to current. Per season: `eventsSearch(season, region: USCANO, limit: 200){ code type start teams{teamNumber} awards{type placement teamNumber} }`. Send a generic browser `User-Agent` (FTCScout refuses Python's). Keep award events with awards and at least 8 teams; `teams` includes any winner missing from the list. Start the file with a PEP 723 block: `requires-python = ">=3.12"`, numpy, scipy.

- [ ] **Step 3: Fit.** `fit(rows) -> (shared, dev)`: one row per award with exactly one 1st place; loss is the softmax log loss over the teams there, plus `0.1 * |shared|² + 2 * |dev|²`; scipy `L-BFGS-B` with gradient, from zeros. For Inspire before championships, leave out teams that already won it that season. Process events by date; same-day events never see each other.

- [ ] **Step 4: Backtest.** For each test season 2023 to current, fit on earlier seasons only. `top3` is how often fewer than 3 teams were rated above the winner, a tie counting half; `random3` is the mean of `3 / teams`. "Any award" comes from 400 simulated draws an event, compared with that event's 1st-place winners. Then refit on everything for the saved weights.

- [ ] **Step 5: Run it.** `uv run --no-project web/scripts/awards_fit.py 2026` from the repo root. Expected: prints the backtest table and `selfcheck ok`, with Inspire top 3 near 0.62 and AUC near 0.77; `awards.json` is under 100KB.

- [ ] **Step 6: Commit** the script and both JSON files: `feat(008): fit award model on NorCal history`

---

### Task 2: Prediction model

**Files:** Create `web/scout/lib/awardModel.ts`; test `web/tests/awards.test.ts`.

**Interfaces:**
- Consumes: both JSON files from Task 1, and its feature order.
- Produces:

```ts
export type AwardEvent = { season: number; code: string; start: string; type: string; teams: number[]; awards: [string, number, number][] };
export type AwardModel = { fitted: string; weights: { shared: number[]; dev: Record<string, number[]> };
  backtest: Record<string, { n: number; top3: number; random3: number }>; events: AwardEvent[] };
export type Target = Pick<AwardEvent, 'season' | 'code' | 'start' | 'type' | 'teams'>;
export type TeamChance = { team: number; any: number; by: Record<string, number>; isNew: boolean; past: { season: number; code: string; award: string; placement: number }[] };
export type Prediction = { awards: { award: string; close: boolean; top: { team: number; p: number }[] }[]; teams: TeamChance[] }; // teams by `any`, high to low; `top` has 3; `past` newest first, judged only

export function isAwardEvent(type: string): boolean;
export function awardsGiven(history: AwardEvent[], season: number): string[];  // this season's, else last season's; draw order, unlisted awards never included
export function awardOdds(model: AwardModel, history: AwardEvent[], target: Target, award: string): Map<number, number>;
export function predict(model: AwardModel, history: AwardEvent[], target: Target): Prediction;
```

- [ ] **Step 1: Write the failing tests.** Helpers: `ev(start, teams, awards, over?)` builds an `AwardEvent` (season 2026, type `Qualifier`); `M` is the real `awards.json`, read with `fs`.

```ts
test("odds match the Python fit", () => {                                   // SC-3
  const target = M.events.find((e) => e.code === P.code && e.season === P.season)!;
  for (const [award, want] of Object.entries(P.odds)) {
    const got = awardOdds(M, M.events, target, award);
    assert.equal(got.size, Object.keys(want).length);
    for (const [team, p] of Object.entries(want)) assert.ok(Math.abs(got.get(+team)! - p) < 0.001);
  }
});
test("no peeking: same-day and later events change nothing", () => {
  const t = ev("2026-12-05", [1, 2, 3], []);
  const later = [ev("2026-12-05", [1, 2, 3], [["Inspire", 1, 1]]), ev("2026-12-12", [1, 2, 3], [["Inspire", 1, 1]])];
  assert.deepEqual(awardOdds(M, later, t, "Inspire"), awardOdds(M, [], t, "Inspire"));
});
test("this season's Inspire winner can't repeat before championships", () => {
  const past = [ev("2026-11-01", [1, 2, 3], [["Inspire", 1, 1]])];
  assert.equal(awardOdds(M, past, ev("2026-12-05", [1, 2, 3], []), "Inspire").get(1), 0);
  assert.ok(awardOdds(M, past, ev("2026-12-05", [1, 2, 3], [], { type: "Championship" }), "Inspire").get(1)! > 0);
  assert.ok(awardOdds(M, past, ev("2026-12-05", [1, 2, 3], []), "Think").get(1)! > 0);
});
test("one award per team: chances add up to the awards given", () => {
  const past = [ev("2025-11-01", [1, 2, 3], [["Inspire", 1, 1], ["Think", 1, 2], ["Design", 1, 3]], { season: 2025 })];
  const { teams } = predict(M, past, ev("2026-12-05", [1, 2, 3, 4, 5], []));
  assert.ok(Math.abs(teams.reduce((s, t) => s + t.any, 0) - 3) < 1e-9);
  for (const t of teams) assert.ok(Math.abs(Object.values(t.by).reduce((a, b) => a + b, 0) - t.any) < 1e-9 && t.any <= 1);
});
test("fewer teams than awards: everyone wins one", () => {
  const past = [ev("2025-11-01", [1, 2, 3], [["Inspire", 1, 1], ["Think", 1, 2], ["Design", 1, 3]], { season: 2025 })];
  assert.deepEqual(predict(M, past, ev("2026-12-05", [8, 9], [])).teams.map((t) => t.any), [1, 1]);
});
test("all-new teams: equal odds, all marked new", () => {
  const t = ev("2026-12-05", [7, 8, 9, 10], []);
  for (const p of awardOdds(M, [], t, "Think").values()) assert.ok(Math.abs(p - 0.25) < 1e-9);
  assert.ok(predict(M, M.events, ev("2026-12-05", [999001, 999002], [])).teams.every((x) => x.isNew));
});
test("same event, same numbers", () => {
  const t = ev("2026-12-05", M.events.at(-1)!.teams, []);
  assert.deepEqual(predict(M, M.events, t), predict(M, M.events, t));
});
test("a team listed twice gets one row", () => {
  assert.deepEqual(predict(M, M.events, ev("2026-12-05", [1, 1, 2], [])).teams.map((t) => t.team).sort(), [1, 2]);
});
test("an award with no fitted weights uses the shared ones and is too close to call", () => {
  const { Think: _, ...dev } = M.weights.dev, { Think: __, ...backtest } = M.backtest;
  const past = [ev("2026-11-01", [1, 2, 3, 4], [["Think", 1, 1]])];
  const a = predict({ ...M, weights: { ...M.weights, dev }, backtest }, past, ev("2026-12-05", [1, 2, 3, 4], [])).awards.find((x) => x.award === "Think")!;
  assert.equal(a.close, true);
  assert.equal(a.top.length, 3);
});
test("too close to call follows the backtest", () => {
  const close = new Map(predict(M, M.events, ev("2026-12-05", M.events.at(-1)!.teams, [])).awards.map((a) => [a.award, a.close]));
  assert.equal(close.get("Inspire"), false);
  assert.equal(close.get("Connect"), true);
});
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, cannot find `awardModel.ts`.
- [ ] **Step 3: Implement.** Remove repeat teams first. Simulate by drawing each award in order from `awardOdds`, zeroing teams that already won and rescaling; stop when no team is left. Use any small seeded generator (such as mulberry32).
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(008): award prediction model`

---

### Task 3: Loading the data

**Files:** Create `web/scout/lib/awardData.ts`; add tests to `web/tests/awards.test.ts`.

**Interfaces:**
- Consumes: `AwardModel`, `AwardEvent` (Task 2); `gql` from `./ftcscout`; `SEASONS` from `./api`.
- Produces:

```ts
export type AwardData = { model: AwardModel; events: AwardEvent[]; stale: boolean }; // stale: this season's awards couldn't be loaded fresh
export function mergeEvents(past: AwardEvent[], live: AwardEvent[]): AwardEvent[];   // one per season+code, live wins, by start date
export function readCache(raw: string | null, now: number): { events: AwardEvent[]; fresh: boolean } | null;
export function loadAwards(): Promise<AwardData>;                                    // shared: one request at a time, kept for the page's life
export function useAwards(): AwardData | null;                                       // null while loading
```

- [ ] **Step 1: Write the failing tests.**

```ts
test("an event in both the saved and live data counts once, live wins", () => {
  const a = ev("2026-11-01", [1], []), b = ev("2026-11-01", [1], [["Think", 1, 1]]);
  assert.deepEqual(mergeEvents([a], [b]), [b]);
});
test("cache: fresh for 6 hours, stale after, ignored when broken", () => {
  const raw = JSON.stringify({ at: 1000, events: [] });
  assert.equal(readCache(raw, 1000 + 5 * 3600e3)!.fresh, true);
  assert.equal(readCache(raw, 1000 + 7 * 3600e3)!.fresh, false);
  for (const bad of [null, "", "{", "{}", '{"at":1,"events":5}']) assert.equal(readCache(bad, 2000), null);
});
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, cannot find `awardData.ts`.
- [ ] **Step 3: Implement.** `import()` the JSON inside `loadAwards`, so other pages don't download it. Live query: Task 1's, for `SEASONS[0].year`. Cache key `ftcscout:awards:${season}`, every storage call in try/catch. On failure use the old cache if any, set `stale: true`, and drop the kept promise so the next visit retries. Keep every event with a team list, awards or not: Task 5 needs the upcoming ones. If `node --test` can't resolve a runtime import, load it inside `loadAwards` with `import()`.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(008): load award history`

---

### Task 4: Awards tab

**Files:** Create `web/scout/views/Awards.tsx`; modify `web/scout/EventApp.tsx` (`TITLES`, `TABS`, `TAB_ICON`, `GUEST_TABS`, `EventTabs`, the tab switch) and `web/scout/scout.css`.

**Interfaces:**
- Consumes: `useAwards` (Task 3); `predict`, `isAwardEvent` (Task 2); `isNorcal`; `awardLook`, `Icon` (007); `ProbBar`, `Card`, `Empty`.
- Produces: `export function Awards({ model }: { model: Model })`.

- [ ] **Step 1: Add the tab.** `['awards', 'Awards']` after Matches, icon `ribbon`, added to `GUEST_TABS`. `EventTabs` takes `awards: boolean` and leaves the tab out unless `isNorcal(code) && isAwardEvent(ev.type) && model.rows.length > 0`. Opening the link anyway shows `<Empty>`: "Award predictions cover NorCal qualifiers, league tournaments and championships once the team list is out."

- [ ] **Step 2: Build the view.** Target teams are `[...model.teams.keys()]`. Call `predict` in `useMemo`. Copy, exactly:
  - Top line: "Based on past NorCal awards only. It can't see this year's portfolio or interview."
  - When `stale`: "Couldn't load this season's awards, so these use past seasons."
  - Loading: "Loading award history…"
  - Table columns: Team, Any award, Inspire, Most likely. *Most likely* is up to two awards that aren't `close` and aren't Inspire, as icon pills with percentages. New teams get a "No NorCal history" pill.
  - Clicking or pressing Enter on a row opens its `past` list ("Inspire Award · 2nd · 2025–26"); if empty, "No judged awards at NorCal events since 2021."
  - Below, one card per award: icon, name, top 3 with `ProbBar`; or "Too close to call".
  - Once the event's own entry in `events` has 1st-place awards: "Won Think" pill on each winner's row, and the winner first in each award card marked "Winner", even when it was too close to call.
  - Percentages are whole numbers, "<1%" below 1.

- [ ] **Step 3: Style for phone.** At 640px and under, rows show team and *Any award*; Inspire and *Most likely* wrap under. No sideways scroll at 390px.

- [ ] **Step 4: Check in a browser** after `npx next build && npx next start -p 3178`, at 1280px and 390px:

| Page | Expect |
|---|---|
| `/events/2026/USCANOBEQ/awards` | Rows sum to about 8 across *Any award*; winners marked if posted; a row opens by mouse and keyboard |
| `/events/2026/SAMPLE/awards` | No tab, explanation shown |
| `/events/2026/USCANOBEQ/awards` with `api.ftcscout.org` blocked and storage cleared | Stale line, predictions still shown |

Also confirm in `web/proxy.ts` and the event page that signed-out visitors can reach it.

- [ ] **Step 5: Run** `npm test`, `npm run typecheck`, `npx next build`. Expected: all pass.
- [ ] **Step 6: Commit:** `feat(008): awards tab on event pages`

---

### Task 5: Team history page

**Files:** Modify `web/scout/views/TeamHistory.tsx` (`EventBlock`), `web/scout/views/Awards.tsx`, `DESIGN.md`.

**Interfaces:**
- Consumes: `useAwards`, `predict`, `HistEvent`.
- Produces, in `Awards.tsx`: `export function AwardLine({ season, code, team }: { season: number; code: string; team: number })`. Renders nothing unless the event is in `AwardData.events`, is an award event that starts today or later (local date), and lists the team.

- [ ] **Step 1: Build `AwardLine`:** "Any award 64% · Inspire 22%", linked to that event's Awards tab, and show it under the title in `EventBlock`.
- [ ] **Step 2: Check in a browser:** a team with an upcoming NorCal event shows the line and its numbers match the Awards tab; past and non-NorCal events show nothing.
- [ ] **Step 3: Document.** One `DESIGN.md` line under Charts: award chances are whole percentages, or "Too close to call".
- [ ] **Step 4: Run** `npm test`, `npm run typecheck`, `npx next build`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat(008): award chances on team history`

## Spec coverage

| Spec | Task |
|---|---|
| FR-1, FR-2, FR-3, FR-4, FR-5 | 2 (FR-4's numbers come from 1) |
| FR-6, FR-10 | 1 |
| FR-7 | 3 |
| FR-8, FR-11, FR-12, FR-13, FR-15, FR-16 | 4 |
| FR-9 | 3 and 4 |
| FR-14 | 5 |
| SC-1, SC-2 | 1 |
| SC-3, SC-4 | 2 |
| SC-5 | 4 |
