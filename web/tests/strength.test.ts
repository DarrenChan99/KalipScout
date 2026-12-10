import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRaw, toStats } from "../scout/lib/strength.ts";

// 40 teams with 2026 results so the OPR spread is usable; team 1 is the best.
const cur = { active: 40, s: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i + 1, [100 - 2 * i, i + 1, 20, 80 - 2 * i]])) };
const prev1 = { active: 1000, s: { 9001: 10 } }; // 9001: no 2026 results, top 1% last season
const prev2 = { active: 1000, s: { 9001: 30 } };

test("real, projected, and no-history teams", () => {
  const raw = buildRaw(cur, prev1, prev2, [1, 9001, 9002]);
  const m = toStats(raw, 2026, cur.active);

  const real = m.get(1)!;
  assert.equal(real.opr, 100);
  assert.equal(real.rank, 1);
  assert.equal(real.proj, undefined);
  assert.deepEqual(real.parts, { auto: 20, tele: 60, eg: 20 }); // rest 80 split 75/25

  const proj = m.get(9001)!;
  assert.equal(proj.rank, null);
  assert.match(proj.proj!, /2025: #10 of 1,000, 2024: #30 of 1,000/);
  assert.ok(proj.pct > 0.9, `strong history projects high, got ${proj.pct}`);

  const none = m.get(9002)!;
  assert.equal(none.pct, 0.35);
  assert.match(none.proj!, /no results in the last two seasons/);
});

test("missing past seasons still project with defaults", () => {
  const m = toStats(buildRaw(cur, null, null, [9001]), 2026, cur.active);
  assert.equal(m.get(9001)!.pct, 0.35);
});

import { overlay } from "../scout/lib/ftcscout.ts";

test("FTCScout's exact numbers replace FIRST's estimates, and FIRST fills what FTCScout lacks", () => {
  // [tot, rank, ranked, auto, dc, eg, rank-1, ranked-1, rank-2, ranked-2, rookieYear]
  const first = {
    1: [40, 10, 500, 10, 22.5, 7.5, 50, 6000, null, null, null],   // FIRST: teleop/endgame guessed 75/25
    2: [30, 20, 500, 8, 16.5, 5.5, 80, 6000, 90, 5800, null],
  };
  const exact = {
    1: [41, 9, 480, 10, 26, 5, 45, 5900, 60, 5700, 2015],           // FTCScout has everything
    2: [null, null, null, null, null, null, null, null, 70, 5800, 2019], // no results this season on FTCScout yet
    3: [null, null, null, null, null, null, 30, 5900, null, null, 2020], // a team FIRST hasn't listed
  };
  const out = overlay(first, exact);
  assert.deepEqual(out[1], [41, 9, 480, 10, 26, 5, 45, 5900, 60, 5700, 2015]);
  assert.deepEqual(out[2], [30, 20, 500, 8, 16.5, 5.5, 80, 6000, 70, 5800, 2019]);
  assert.deepEqual(out[3], [null, null, null, null, null, null, 30, 5900, null, null, 2020]);
});

import { sdOf, swingWord } from "../scout/lib/model.ts";

test("swing: spread of a team's match contributions, ranked against the event", () => {
  assert.equal(sdOf([10, 12]), null); // too few
  assert.equal(sdOf([10, 10, 10]), 0);
  assert.ok(Math.abs(sdOf([10, 20, 30])! - 10) < 1e-9);
  const all = [2, 4, 6, 8, 10, 12, null];
  assert.equal(swingWord(2, all)?.word, "Steady");
  assert.equal(swingWord(7, all)?.word, "Mixed");
  assert.equal(swingWord(12, all)?.word, "Erratic");
  assert.equal(swingWord(null, all), null);
});
