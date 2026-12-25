import { test } from "node:test";
import assert from "node:assert/strict";
import { eventOpr, missingKeys, toEvent, utc, type FEvent, type FMatch } from "../lib/first.ts";

const ev: FEvent = {
  code: "USCANOX", name: "Test QT ", type: "2", typeName: "Qualifier", regionCode: "USCANO", venue: "Gym", city: "Atherton",
  stateprov: "CA", liveStreamUrl: null, timezone: "America/Los_Angeles", dateStart: "2026-12-06T00:00:00", dateEnd: "2026-12-06T00:00:00",
};
const m = (lvl: string, series: number, n: number, [r1, r2, b1, b2]: number[], red: number, blue: number, redFoul = 0): FMatch => ({
  description: "", tournamentLevel: lvl, series, matchNumber: n, startTime: "2026-12-06T11:10:00", actualStartTime: "2026-12-06T11:10:03.677",
  postResultTime: "2026-12-06T11:13:26", scoreRedFinal: red, scoreRedFoul: redFoul, scoreRedAuto: 10, scoreBlueFinal: blue, scoreBlueFoul: 0, scoreBlueAuto: 5,
  teams: [[r1, "Red1"], [r2, "Red2"], [b1, "Blue1"], [b2, "Blue2"]].map(([t, s]) => ({ teamNumber: t as number, station: s as string, noShow: false, dq: false })),
});

test("FIRST → FTCScout shape: ids, stations, no-penalty scores, UTC times", () => {
  const e = toEvent(2026, ev, [{ teamNumber: 1, nameShort: "One" }], [m("QUALIFICATION", 0, 3, [1, 2, 3, 4], 61, 70, 20), m("PLAYOFF", 2, 1, [1, 2, 3, 4], 50, 40)],
    [{ matchLevel: "QUALIFICATION", matchSeries: 0, matchNumber: 3, alliances: [{ alliance: "Red", teleopParkPoints: 5, swarmRP: true, pollinator1RP: false, pollinator2RP: true }] }],
    [{ teamNumber: 1, rank: 2, wins: 1, losses: 0, ties: 0, sortOrder1: 2.5, sortOrder2: 61.3, matchesPlayed: 4 }]);
  const [q, p] = e.matches;
  assert.equal(e.name, "Test QT");
  assert.equal(e.type, "Qualifier");
  assert.deepEqual([q.id, q.tournamentLevel, p.id, p.tournamentLevel, p.series], [3, "Quals", 22001, "DoubleElim", 2]);
  assert.deepEqual(q.teams[1], { teamNumber: 2, alliance: "Red", station: "Two", noShow: false, dq: false });
  // Red committed 20 in fouls: Blue's no-penalty score is 70 - 20.
  assert.deepEqual(q.scores!.blue, { total: 70, np: 50, auto: 5, eg: 0 });
  assert.deepEqual(q.scores!.red, { total: 61, np: 61, auto: 10, eg: 5, rpA: true, rpB: false, rpC: true });
  assert.equal(q.actualStartTime, "2026-12-06T19:10:03.677Z"); // PST is UTC-8
  assert.deepEqual(e.teams[0].stats, { rank: 2, wins: 1, losses: 0, ties: 0, rs: 2.5, tb: 61.3, mp: 4 }); // FIRST's ranking score and first tiebreaker
  assert.equal(utc("2026-07-01T12:00:00", "America/Los_Angeles"), "2026-07-01T19:00:00.000Z"); // PDT
});

test("eventOpr recovers per-team contributions from alliance scores", () => {
  const c: Record<number, number> = { 1: 40, 2: 30, 3: 20, 4: 10 };
  const pairs = [[1, 2, 3, 4], [1, 3, 2, 4], [1, 4, 2, 3], [2, 3, 1, 4], [2, 4, 1, 3], [3, 4, 1, 2]];
  const opr = new Map(eventOpr(pairs.map((t, i) => m("QUALIFICATION", 0, i + 1, t, c[t[0]] + c[t[1]], c[t[2]] + c[t[3]]))).map(([n, v]) => [n, v]));
  for (const n of [1, 2, 3, 4]) assert.ok(Math.abs(opr.get(n)! - c[n]) < 0.01, `${n}: ${opr.get(n)}`);
});

test("missing FIRST API settings are named, and only the missing ones", () => {
  assert.match(missingKeys({ FTC_API_USER: "u", FTC_API_KEY: "" })!, /Missing settings: FTC_API_KEY\./);
  assert.equal(missingKeys({ FTC_API_USER: "u", FTC_API_KEY: "k" }), null);
});
