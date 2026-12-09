import { test } from "node:test";
import assert from "node:assert/strict";
import { loadEvent } from "../lib/fixtures/event.ts";

test("mid-event fixture: split played/upcoming, P(top4) sums to 4", () => {
  const e = loadEvent(10);
  assert.equal(e.matches.length, 19);
  assert.equal(e.matches.filter((m) => m.played).length, 10);
  const total = e.teams.reduce((s, t) => s + t.pTop4, 0);
  assert.ok(Math.abs(total - 4) < 1e-9, String(total));
  for (const m of e.matches) assert.ok(m.pRed > 0 && m.pRed < 1);
  assert.deepEqual(e.teams.map((t) => t.epa), [...e.teams.map((t) => t.epa)].sort((a, b) => b - a));
});
