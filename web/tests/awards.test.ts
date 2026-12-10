import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { awardOdds, predict, type AwardEvent, type AwardModel } from "../scout/lib/awardModel.ts";
import { mergeEvents, readCache } from "../scout/lib/awardData.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const M: AwardModel = read("../scout/lib/awardHistory.json");
const P: { season: number; code: string; odds: Record<string, Record<string, number>> } = read("./fixtures/awards-parity.json");
const ev = (start: string, teams: number[], awards: AwardEvent["awards"], over: Partial<AwardEvent> = {}): AwardEvent =>
  ({ season: 2026, code: "X", start, type: "Qualifier", teams, awards, ...over });
const three = () => [ev("2025-11-01", [1, 2, 3], [["Inspire", 1, 1], ["Think", 1, 2], ["Design", 1, 3]], { season: 2025 })];

test("odds match the Python fit", () => {
  const target = M.events.find((e) => e.code === P.code && e.season === P.season)!;
  assert.ok(Object.keys(P.odds).length >= 5);
  for (const [award, want] of Object.entries(P.odds)) {
    const got = awardOdds(M, M.events, target, award);
    assert.equal([...got.values()].filter((p) => p > 0).length, Object.keys(want).length);
    for (const [team, p] of Object.entries(want)) assert.ok(Math.abs(got.get(+team)! - p) < 0.001, `${award} ${team}`);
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
  const { teams } = predict(M, three(), ev("2026-12-05", [1, 2, 3, 4, 5], []));
  assert.ok(Math.abs(teams.reduce((s, t) => s + t.any, 0) - 3) < 1e-9);
  for (const t of teams) assert.ok(Math.abs(Object.values(t.by).reduce((a, b) => a + b, 0) - t.any) < 1e-9 && t.any <= 1);
});
test("fewer teams than awards: everyone wins one", () => {
  assert.deepEqual(predict(M, three(), ev("2026-12-05", [8, 9], [])).teams.map((t) => t.any), [1, 1]);
});
test("no one eligible for Inspire: it goes unawarded, nothing breaks", () => {
  const past = [ev("2026-11-01", [1], [["Inspire", 1, 1]])];
  assert.deepEqual(predict(M, past, ev("2026-12-05", [1], [])).teams.map((t) => t.any), [0]);
  assert.deepEqual(predict(M, past, ev("2026-12-05", [], [])).teams, []);
});
test("all-new teams: equal odds, all marked new", () => {
  for (const p of awardOdds(M, [], ev("2026-12-05", [7, 8, 9, 10], []), "Think").values()) assert.ok(Math.abs(p - 0.25) < 1e-9);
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
  assert.equal(close.get("Sustain"), true);
});
test("an event in both the saved and live data counts once, live wins", () => {
  const a = ev("2026-11-01", [1], []), b = ev("2026-11-01", [1], [["Think", 1, 1]]);
  assert.deepEqual(mergeEvents([a], [b]), [b]);
});
test("award cache: fresh for 6 hours, stale after, ignored when broken", () => {
  const raw = JSON.stringify({ at: 1000, events: [] });
  assert.equal(readCache(raw, 1000 + 5 * 3600e3)!.fresh, true);
  assert.equal(readCache(raw, 1000 + 7 * 3600e3)!.fresh, false);
  for (const bad of [null, "", "{", "{}", "null", '{"at":1,"events":5}', '{"at":1,"events":[{}]}']) assert.equal(readCache(bad, 2000), null);
});
