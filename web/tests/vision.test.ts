import test from "node:test";
import assert from "node:assert/strict";
import { applyCorrections, running, needsCheck, trail, type Moment } from "../lib/vision.ts";

const events: Moment[] = [
  { id: "a", kind: "score", alliance: "red", slot: null, t: 2, conf: .55 },
  { id: "b", kind: "tip", alliance: "blue", slot: null, t: 2, conf: .91 },
  { id: "c", kind: "score", alliance: "red", slot: "R1", t: 3, conf: .83 },
];

test("scores and tips include the current instant, preserve unknowns and rewind", () => {
  const now = running(events, 2);
  assert.equal(now("red","score").length,1);
  assert.equal(now("red","score",null).length,1);
  assert.equal(now("red","score","R1").length,0);
  assert.equal(now("blue","tip").length,1);
  assert.equal(running(events,1)("red","score").length,0);
});

test("corrections change credit and counts without editing the result", () => {
  const edited = applyCorrections(events, { a: { action: "assign", slot: "R2" }, b: { action: "accept" }, c: { action: "wrong" } });
  const now = running(edited,3);
  assert.equal(now("red","score","R2").length,1);
  assert.equal(now("red","score").length,1);
  assert.equal(now("red","score",null).length,0);
  assert.equal(events[0].slot,null);
  assert.equal(running(applyCorrections(events,{}),3)("red","score").length,2);
});

test("linked launch follows score reassignment without accepting the launch or changing sides", () => {
  const pair: Moment[] = [
    { ...events[0], kind: "launch", id: "start", shot_id: "1" },
    { ...events[0], shot_id: "1" },
  ];
  const credited = applyCorrections(pair,{ a: { action:"assign",slot:"R2" } });
  assert.equal(credited[0].slot,"R2");
  assert.equal(credited[0].correction,undefined);
  assert.equal(credited[1].slot,"R2");
  assert.equal(applyCorrections(pair,{ a: { action:"assign",slot:"B1" } })[1].slot,null);
});


test("a ball needs a check when Vision flags it, or on older results when its shooter or read is weak", () => {
  const [weak,sure,good] = events;
  assert.deepEqual([weak,sure,good].map(needsCheck),[true,false,false]);
  assert.equal(needsCheck({ ...weak, conf:.95 }),true);
  assert.equal(needsCheck({ ...weak, review:false }),false);
  assert.equal(needsCheck({ ...good, review:true }),true);
  assert.equal(needsCheck({ ...good, review:true, correction:{ action:"accept" } }),false);
});

test("a robot's path breaks where it was out of view and ends exactly at the current time", () => {
  const samples: [number,number,number][] = [[0,0,0],[.2,2,0],[.4,4,0],[5,50,0],[5.2,52,0]];
  assert.deepEqual(trail(samples,0,9).lines,[[[0,0],[2,0],[4,0]],[[50,0],[52,0]]]);
  const moving = trail(samples,.1,.3);
  assert.equal(moving.lines.length,1);
  assert.ok(Math.abs(moving.at!.x-3) < 1e-9 && moving.at!.seen);
  assert.deepEqual(trail(samples,1,3),{ lines:[], at:{ x:4, y:0, seen:false } });
  assert.equal(trail(samples,-5,-1).at,undefined);
});
