import { test } from "node:test";
import assert from "node:assert/strict";
import { score } from "../lib/truth.ts";

const shot = (id: number, t: number, scored = true, slot: string | null = "R1") => ({ id, t, scored, slot });
const tap = (id: number, t: number, kind: "scored" | "missed" = "scored", slot: string | null = null) => ({ id, t, kind, slot });

test("matches each tap to the nearest shot once, within 0.5 s", () => {
  const s = score([shot(0, 10.2), shot(1, 10.5), shot(2, 30)], [tap(0, 10.0), tap(1, 10.4), tap(2, 50)]);
  assert.equal(s.found, 2);
  assert.deepEqual(s.falseShots.map((x) => x.id), [2]);
  assert.deepEqual(s.missedTaps.map((x) => x.id), [2]);
  assert.equal(s.recall, 2 / 3);
  assert.equal(s.precision, 2 / 3);
  assert.ok(Math.abs(s.offset! - 0.15) < 1e-9); // +0.1 and +0.2: detections run late
});

test("scored count, outcome and robot agreement", () => {
  const s = score([shot(0, 1, true, "R1"), shot(1, 5, false, "R2"), shot(2, 9, true, "R1")],
    [tap(0, 1, "scored", "R1"), tap(1, 5, "scored", "R1"), tap(2, 9, "scored")]);
  assert.equal(s.scoredError, 2 - 3);
  assert.equal(s.outcomeRight, 2 / 3);
  assert.equal(s.robotRight, 1 / 2); // only taps that named a robot count
});

test("no taps or no shots gives nulls, not NaN", () => {
  const s = score([], []);
  assert.equal(s.recall, null);
  assert.equal(s.offset, null);
});

test("only the tapped stretch is judged: shots outside first..last tap aren't false", () => {
  const s = score([shot(0, 2), shot(1, 10.1), shot(2, 12), shot(3, 90)], [tap(0, 10), tap(1, 12.2)]);
  assert.equal(s.shots, 2);
  assert.equal(s.falseShots.length, 0);
  assert.equal(s.precision, 1);
  assert.equal(score([shot(0, 1)], []).shots, 0);
});
