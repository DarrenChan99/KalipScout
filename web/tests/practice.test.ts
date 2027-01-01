import { test } from "node:test";
import assert from "node:assert/strict";
import { derive, drivers, dropShot, stats, streak, TIMING, type Tap } from "../scout/lib/practice.ts";

const made = (...ts: number[]): Tap[] => ts.map((t) => [t, "m"]);

test("taps more than 3 s apart start a new volley; made/shot per volley (SC-2)", () => {
  const d = derive([[1, "m"], [1.4, "x"], [1.8, "m"], [9, "x"], [20, "m"]]);
  assert.deepEqual(d.V.map((v) => `${v.made}/${v.shot}`), ["2/3", "0/1", "1/1"]);
  assert.deepEqual(d.V[0].seq, [true, false, true]);
  assert.equal(d.V[0].short, false);
  assert.equal(d.V[1].short, true);
});

test("open volley: only while the last tap is within 3 s of now", () => {
  const taps = made(10, 10.4);
  assert.ok(derive(taps, 12).open);
  assert.equal(derive(taps, 13.5).open, null);
  assert.equal(derive(taps).open, null);
});

test("8 made log one auto tip; balls past 8 count toward the next", () => {
  const d = derive(made(1, 1.3, 1.6, 1.9, 10, 10.3, 10.6, 10.9, 11.2));
  assert.deepEqual(d.T, [{ t: 10.9, auto: true }]);
  assert.equal(d.cnt, 1);
});

test("manual tip resets the count; a manual tip within 3 s of an auto tip is the same tip", () => {
  assert.equal(derive([...made(1, 2, 3), [5, "t"]]).cnt, 0);
  const eight = made(1, 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.1);
  assert.equal(derive([...eight, [5, "t"]]).T.length, 1);
  assert.equal(derive([...eight, [7, "t"]]).T.length, 2);
});

test("undo tip removes the last auto tip and restores the count", () => {
  const d = derive([...made(1, 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.1), [4, "u"]]);
  assert.equal(d.T.length, 0);
  assert.equal(d.cnt, 8);
  assert.equal(derive([...made(1), [2, "t"], [3, "u"]]).T.length, 1); // manual tips aren't undone by "u"
});

test("stats: gaps skip short volleys and the auto→teleop transition; spread is half the IQR", () => {
  const vol = (t: number, n = 4): Tap[] => Array.from({ length: n }, (_, i) => [t + i * 0.4, "m"] as Tap);
  const taps = [...vol(5), ...vol(25), ...vol(40), ...vol(47, 1), ...vol(52), ...vol(62), ...vol(72)];
  const s = stats(derive(taps));
  assert.deepEqual(s.gaps.map((g) => +g.g.toFixed(1)), [20, 7, 5, 10, 10]); // 25→40 crosses the transition
  assert.deepEqual(s.gaps.map((g) => g.short), [false, false, true, false, false]);
  assert.equal(s.med, 10);
  assert.equal(s.spread, (s.q3! - s.q1!) / 2);
  assert.equal(s.vols, 7);
  assert.equal(s.short, 1);
  assert.equal(s.made, 25);
  assert.equal(s.acc, 1);
  assert.equal(s.bpv, 4);
});

test("stats on an empty run don't throw", () => {
  const s = stats(derive([]));
  assert.equal(s.med, null);
  assert.equal(s.acc, null);
  assert.equal(s.bpv, null);
  assert.equal(s.tips, 0);
});

test("cycle time: tip to tip, the first from the run's start", () => {
  const s = stats(derive([[50, "t"], [70, "t"]]), 38);
  assert.deepEqual(s.cyc, [12, 20]);
});

test("streak counts trailing gaps within 15% of the median, from 3 gaps", () => {
  const at = (...ts: number[]) => derive(ts.flatMap((t) => [[t, "m"], [t + 0.3, "m"], [t + 0.6, "m"]] as Tap[]));
  assert.equal(streak(at(40, 50, 60)), 0); // 2 gaps
  assert.equal(streak(at(40, 50, 60, 70, 80)), 4);
  assert.equal(streak(at(40, 50, 60, 75, 85)), 1);
});

test("timing per match type uses the game clock", () => {
  assert.deepEqual([TIMING.full.start, TIMING.full.end], [0, 158]);
  assert.deepEqual([TIMING.auto.start, TIMING.auto.end], [0, 30]);
  assert.deepEqual([TIMING.tele.start, TIMING.tele.end], [38, 158]);
  assert.equal(TIMING.free.end, null);
});

test("drivers: names from earlier runs, newest first, no blanks or repeats", () => {
  const e = (driver: string, at: number) => ({ kind: "practice", driver, at });
  assert.deepEqual(drivers([e("Sam", 1), e("Alex", 3), e("", 4), e("Sam", 2), { kind: "match", at: 9 }]), ["Alex", "Sam"]);
});

test("a volley ends on Enter ('e') or, if Enter is forgotten, after a GAP without shots", () => {
  const taps: Tap[] = [[1, "m"], [2, "m"], [3, "x"], [3.5, "e"], [4, "m"], [4.5, "e"], [5, "e"], [6, "x"], [6.5, "m"], [20, "m"]];
  const d = derive(taps, 21);
  assert.deepEqual(d.V.map((v) => `${v.made}/${v.shot}`), ["2/3", "1/1", "1/2", "1/1"]);
  assert.equal(d.open, d.V[3]);
  assert.equal(derive(taps, 23.5).open, null); // forgot Enter: closes itself after GAP
  assert.equal(derive(taps.slice(0, 7), 5).open, null);
});

test("dropShot removes the last shot call and reopens its volley", () => {
  const taps: Tap[] = [[1, "m"], [2, "m"], [3, "x"], [4, "e"]];
  const t = dropShot(taps);
  assert.deepEqual(t, [[1, "m"], [2, "m"]]);
  const d = derive([...t, [5, "m"], [6, "e"]], 10, true);
  assert.deepEqual(d.V.map((v) => `${v.made}/${v.shot}`), ["3/3"]);
  assert.deepEqual(dropShot([[1, "t"]]), [[1, "t"]]);
});

test("tips by hand: 8 made log nothing, each TIP tap logs one and restarts the ball count", () => {
  const nine = made(1, 1.3, 1.6, 1.9, 2.2, 2.5, 2.8, 3.1, 3.4);
  const d = derive(nine, undefined, undefined, false);
  assert.equal(d.T.length, 0);
  assert.equal(d.cnt, 9);
  const e = derive([...nine, [4, "t"], [5, "m"], [6, "t"]], undefined, undefined, false);
  assert.deepEqual(e.T, [{ t: 4, auto: false }, { t: 6, auto: false }]);
  assert.equal(e.cnt, 0);
  assert.equal(derive(nine).T.length, 1); // runs saved before this keep their tips
});
