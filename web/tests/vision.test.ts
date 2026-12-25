import test from "node:test";
import assert from "node:assert/strict";
import { applyCorrections, running, confidence, type Moment } from "../lib/vision.ts";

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
  assert.equal(confidence(running(events,3)("red","score")), "55%");
  assert.equal(running(events,1)("red","score").length,0);
});

test("corrections change credit and counts without editing the result", () => {
  const edited = applyCorrections(events, { a: { action: "assign", slot: "R2" }, b: { action: "accept" }, c: { action: "wrong" } });
  const now = running(edited,3);
  assert.equal(now("red","score","R2").length,1);
  assert.equal(now("red","score").length,1);
  assert.equal(now("red","score",null).length,0);
  assert.equal(confidence(now("blue","tip")), "Checked");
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

