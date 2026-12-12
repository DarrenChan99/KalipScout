import { test } from "node:test";
import assert from "node:assert/strict";
import { allianceCount, bestPicks, placeOdds, qualPoints, selectionPoints } from "../scout/lib/advance.ts";

test("qualification points match the manual's sample table (Table 4-3, 28 teams)", () => {
  const want: Record<number, number> = { 1: 16, 2: 15, 3: 14, 4: 14, 12: 10, 13: 10, 14: 10, 25: 6, 26: 5, 27: 5, 28: 4 };
  for (const [r, p] of Object.entries(want)) assert.equal(qualPoints(+r, 28), p, `rank ${r}`);
  for (const n of [8, 16, 24, 40, 64]) for (let r = 1; r <= n; r++) { const p = qualPoints(r, n); assert.ok(p >= 2 && p <= 16, `${r}/${n} → ${p}`); }
});

test("selection points and alliance counts (Tables 4-1, 13-2)", () => {
  assert.equal(selectionPoints(3), 18);
  assert.deepEqual([10, 11, 20, 21, 40, 41].map(allianceCount), [2, 4, 4, 6, 6, 8]);
});

test("brackets: every alliance finishes somewhere, every place is filled the right number of times", () => {
  const coin = () => 0.5;
  for (const [n, filled] of [[2, [1, 1]], [4, [1, 1, 1, 1]], [6, [1, 1, 1, 1, 2, 0]], [8, [1, 1, 1, 1, 2, 0, 2, 0]]] as const) {
    const o = placeOdds(Array.from({ length: n }, (_, i) => 100 - i), coin);
    for (const row of o) assert.ok(Math.abs(row.reduce((a, b) => a + b, 0) - 1) < 1e-9, `${n}: row sums to 1`);
    filled.forEach((c, k) => assert.ok(Math.abs(o.reduce((a, r) => a + r[k], 0) - c) < 1e-9, `${n}: place ${k + 1}`));
  }
  // A much stronger alliance almost always wins
  const sure = placeOdds([300, 100, 100, 100], (x, y) => (x > y ? 0.99 : x < y ? 0.01 : 0.5));
  assert.ok(sure[0][0] > 0.97);
});

test("best pick: the robot that raises our playoff finish most, after the alliances ahead take theirs", () => {
  const epa: Record<number, number> = { 1: 100, 2: 90, 3: 80, 4: 70, 5: 60, 6: 50, 7: 40, 8: 30, 9: 120, 10: 20, 11: 10, 12: 5 };
  const plan = bestPicks({
    us: 3, alliance: 2, alliances: 4, order: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], epa: (n) => epa[n],
    pWin: (x, y) => 1 / (1 + Math.exp(-(x - y) / 20)),
  });
  assert.equal(plan.selection, 19);
  assert.deepEqual(plan.gone, [1, 9]); // alliance 1's lead takes the 120 robot
  assert.equal(plan.options[0].team, 2); // then the best robot left is 2
  assert.ok(plan.options[0].points > plan.options.at(-1)!.points);
});
