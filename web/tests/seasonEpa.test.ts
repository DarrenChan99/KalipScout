import test from "node:test";
import assert from "node:assert/strict";
import { buildBoard, type SeasonEvent } from "../scout/lib/seasonEpa.ts";

const s = (np: number, total = np) => ({ totalPoints: total, totalPointsNp: np, autoPoints: np / 4 });
const ev = (code: string, regionCode: string, start: string, games: [number[], number[], number, number][]): SeasonEvent => ({
  code, regionCode, start,
  teams: [...new Set(games.flatMap(([r, b]) => [...r, ...b]))].map((n) => ({ teamNumber: n, team: { name: `T${n}`, location: { city: "Fremont", state: "CA", country: "USA" } } })),
  matches: games.map(([r, b, sr, sb], i) => ({
    id: i + 1, tournamentLevel: "Quals", series: 0, matchNum: i + 1, hasBeenPlayed: true, scores: { red: s(sr), blue: s(sb) },
    teams: [...r.map((n) => ({ teamNumber: n, alliance: "Red", noShow: false })), ...b.map((n) => ({ teamNumber: n, alliance: "Blue", noShow: false }))],
  })),
});
const first = ev("A", "USCANO", "2026-11-01", [[[1, 2], [3, 4], 100, 40], [[1, 3], [2, 4], 100, 40]]);

test("a team's EPA carries from one event into the next, whatever order events arrive in", () => {
  const alone = buildBoard(2026, [first]).rows.find((r) => r.num === 1)!;
  const second = ev("B", "USCASD", "2026-12-01", [[[1, 5], [6, 7], 20, 20]]);
  const both = buildBoard(2026, [second, first]).rows.find((r) => r.num === 1)!;
  const cold = buildBoard(2026, [second]).rows.find((r) => r.num === 1)!;
  assert.ok(both.epa < alone.epa, "the weak second event pulls it down");
  assert.ok(both.epa > cold.epa + 5, "but it still remembers the first");
});

test("record, average, high score and best event span the season", () => {
  const r = buildBoard(2026, [first, ev("B", "USCANO", "2026-12-01", [[[1, 5], [6, 7], 20, 60]])]).rows.find((x) => x.num === 1)!;
  assert.deepEqual([r.w, r.l, r.t, r.avg, r.high, r.best, r.where], [2, 1, 0, 73.3, 100, "A", "Fremont, CA"]);
});

test("home region is where a team played most; a tie goes to the first", () => {
  const g: [number[], number[], number, number][] = [[[1, 2], [3, 4], 10, 5]];
  const e = (c: string, reg: string, d: string) => ev(c, reg, d, g);
  assert.equal(buildBoard(2026, [e("A", "USCANO", "2026-10-01"), e("B", "USNV", "2026-11-01")]).rows[0].region, "USCANO");
  assert.equal(buildBoard(2026, [e("A", "USCANO", "2026-10-01"), e("B", "USNV", "2026-11-01"), e("C", "USNV", "2026-12-01")]).rows[0].region, "USNV");
});

test("no-shows and unplayed matches don't count", () => {
  const e = structuredClone(first);
  e.matches[1].teams.find((t) => t.teamNumber === 4)!.noShow = true;
  e.matches.push({ ...e.matches[0], id: 3, matchNum: 3, hasBeenPlayed: false, scores: null });
  const r = buildBoard(2026, [e]).rows.find((x) => x.num === 4)!;
  assert.equal(r.avg, 40);
  assert.equal(r.high, 40);
});
