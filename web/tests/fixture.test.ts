import { test } from "node:test";
import assert from "node:assert/strict";
import { loadEvent } from "../lib/fixtures/event.ts";
import { mergeEvents } from "../lib/first.ts";
import raw from "../lib/fixtures/USCANOBEQ.raw.json" with { type: "json" };

const ev = raw.data.eventByCode;

test("mid-event fixture: split played/upcoming, P(top4) sums to 4", () => {
  const e = loadEvent(ev, "USCANOBEQ", 10);
  assert.equal(e.matches.length, 19);
  assert.equal(e.matches.filter((m) => m.played).length, 10);
  const total = e.teams.reduce((s, t) => s + t.pTop4, 0);
  assert.ok(Math.abs(total - 4) < 1e-9, String(total));
  for (const m of e.matches) assert.ok(m.pRed > 0 && m.pRed < 1);
  assert.deepEqual(e.teams.map((t) => t.epa), [...e.teams.map((t) => t.epa)].sort((a, b) => b - a));
});

test("live states: finished event and pre-event (no stats, no schedule)", () => {
  const done = loadEvent(ev, "USCANOBEQ");
  assert.equal(done.played, 19);
  assert.ok(done.matches.every((m) => m.played));
  const pre = loadEvent({ ...ev, matches: [], teams: ev.teams.map((t, i) => ({
    ...t, stats: null, team: { ...t.team, quickStats: i ? { tot: { value: 50 - i }, auto: { value: 10 }, dc: { value: 40 - i } } : null },
  })) }, "X");
  assert.equal(pre.played, 0);
  assert.equal(pre.accuracy, null);
  assert.equal(pre.teams[0].epa, 49); // season quickStats stand in for event OPR
  assert.equal(pre.teams.at(-1)!.epa, 0); // no data at all
  assert.ok(pre.teams.every((t) => t.rankNow === null && Number.isFinite(t.predRank)));
});

test("merge: FIRST schedule/scores win, FTCScout supplies stats", () => {
  const first = { ...ev, teams: ev.teams.map((t) => ({ ...t, stats: null, team: { name: "FIRST " + t.teamNumber } })),
    matches: ev.matches.slice(0, 2) };
  const m = mergeEvents(ev, first)!;
  assert.equal(m.matches.length, 2);
  assert.equal(m.teams[0].team.name, "FIRST " + ev.teams[0].teamNumber);
  assert.deepEqual(m.teams[0].stats, ev.teams[0].stats);
  assert.equal(mergeEvents(ev, null), ev);
  assert.equal(mergeEvents(null, { ...first, teams: [] })!.teams.length, 0);
});
