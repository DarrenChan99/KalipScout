import { test } from "node:test";
import assert from "node:assert/strict";
import { redWinProb, scoreSigma, SEASON_PARAMS } from "../lib/epa/winProbability.ts";

const P = SEASON_PARAMS;

test("equal alliances and empty alliances are 50/50", () => {
  assert.equal(redWinProb([40, 30], [35, 35], P), 0.5);
  assert.equal(redWinProb([], [], P), 0.5);
});

test("stronger red alliance favored, symmetric", () => {
  const r = redWinProb([75, 67], [29, 28], P);
  assert.ok(r > 0.9 && r < 1, String(r));
  assert.ok(Math.abs(redWinProb([29, 28], [75, 67], P) - (1 - r)) < 1e-9);
});

test("sigma follows a * EPA^p, floored at 1", () => {
  assert.ok(Math.abs(scoreSigma(100, P) - P.a * 100 ** P.p) < 1e-9);
  assert.equal(scoreSigma(0, P), P.a);
});
