import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { awardOdds, predict, type AwardEvent, type AwardModel } from "../scout/lib/awardModel.ts";
import { mergeEvents, readCache } from "../scout/lib/awardData.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const M: AwardModel = read("../scout/lib/awardHistory.json");
const P: { season: number; code: string; odds: Record<string, Record<string, number>>; jsr: Record<string, number> } = read("./fixtures/awards-parity.json");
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
  assert.ok(a.top.length >= 1 && a.top.length <= 5);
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

// 009: JSR, uncertainty, contenders, what-if
const flat: AwardModel = { ...M, sigma0: 0 };
test("JSR matches the Python fit", () => {
  const target = M.events.find((e) => e.code === P.code && e.season === P.season)!;
  const got = new Map(predict(M, M.events, target).teams.map((t) => [t.team, t.jsr]));
  assert.ok(Object.keys(P.jsr).length >= 8);
  for (const [team, j] of Object.entries(P.jsr)) assert.ok(Math.abs(got.get(+team)! - j) < 0.001, `${team}`);
});
test("JSR is 0 for a returning team with no awards; sd shrinks with events seen", () => {
  const past = [ev("2025-11-01", [1, 2, 3, 4], [["Think", 1, 2]], { season: 2025 }), ev("2026-11-01", [1, 2, 3, 4], [["Think", 1, 3]])];
  const t = new Map(predict(M, past, ev("2026-12-05", [1, 9], [])).teams.map((x) => [x.team, x]));
  assert.ok(Math.abs(t.get(1)!.jsr) < 1e-9);
  assert.ok(t.get(9)!.isNew && t.get(9)!.sd > t.get(1)!.sd && t.get(1)!.sd > 0);
  for (const x of t.values()) assert.ok(Math.abs(Object.values(x.lean).reduce((a, b) => a + b, 0)) < 1e-9);
});
test("an old model file without sigma0 still predicts, with no ±", () => {
  const { sigma0: _, ...old } = M;
  assert.ok(predict(old as AwardModel, three(), ev("2026-12-05", [1, 2, 3], [])).teams.every((t) => t.sd === 0));
});
test("contenders: in chance order, at most 5, each at least 5%", () => {
  for (const a of predict(M, M.events, ev("2026-12-05", M.events.at(-1)!.teams, [])).awards) {
    assert.ok(a.top.length <= 5 && a.top.every((x) => x.p >= 0.05));
    assert.deepEqual(a.top.map((x) => x.p), [...a.top.map((x) => x.p)].sort((x, y) => y - x));
  }
});

/** Exact chances for the sequential draw (sd 0) by enumerating every outcome, given marks. */
function exact(model: AwardModel, history: AwardEvent[], target: AwardEvent, fixed: Record<string, number>) {
  const list = ["Inspire", "Think", "Design"], teams = target.teams;
  const odds = list.map((a) => awardOdds(model, history, target, a));
  const out = new Map<string, number>();
  let total = 0;
  const go = (k: number, taken: number[], p: number) => {
    if (k === list.length) {
      if (list.some((a, i) => a in fixed && taken[i] !== fixed[a])) return;
      total += p;
      taken.forEach((t, i) => out.set(`${list[i]}:${t}`, (out.get(`${list[i]}:${t}`) ?? 0) + p));
      return;
    }
    const left = teams.filter((t) => !taken.includes(t));
    const sum = left.reduce((s, t) => s + odds[k].get(t)!, 0);
    for (const t of left) if (odds[k].get(t)) go(k + 1, [...taken, t], (p * odds[k].get(t)!) / sum);
  };
  go(0, [], 1);
  return (a: string, t: number) => (out.get(`${a}:${t}`) ?? 0) / total;
}
test("what-if matches exact enumeration", () => {
  const hist = three(), target = ev("2026-12-05", [1, 2, 3, 4], []);
  for (const fixed of [{}, { Think: 1 }, { Design: 4, Inspire: 2 }] as Record<string, number>[]) {
    const want = exact(flat, hist, target, fixed), got = predict(flat, hist, target, fixed);
    for (const t of got.teams) for (const a of ["Inspire", "Think", "Design"]) assert.ok(Math.abs(t.by[a] - want(a, t.team)) < 0.03, `${JSON.stringify(fixed)} ${a} ${t.team}: ${t.by[a]} vs ${want(a, t.team)}`);
  }
});
test("what-if: no marks equals {}, a marked team is certain, impossible marks say so", () => {
  const hist = three(), target = ev("2026-12-05", [1, 2, 3, 4], []);
  assert.deepEqual(predict(M, hist, target), predict(M, hist, target, {}));
  const p = predict(M, hist, target, { Think: 3 });
  const t3 = p.teams.find((t) => t.team === 3)!;
  assert.equal(t3.by.Think, 1); assert.equal(t3.any, 1); assert.deepEqual(p.fixed, { Think: 3 });
  assert.equal(predict(M, hist, target, { Think: 3, Design: 3 }).impossible, true);
  const won = [ev("2026-11-01", [1, 2, 3, 4], [["Inspire", 1, 1]])];
  assert.equal(predict(M, won, target, { Inspire: 1 }).impossible, true);
  assert.equal(predict(M, hist, target, { Think: 77 }).impossible, true);
});
