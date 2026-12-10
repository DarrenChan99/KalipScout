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
