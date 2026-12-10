import { test } from "node:test";
import assert from "node:assert/strict";
import { boxAt } from "../lib/overlay.ts";

const boxes: [number, number, number, number, number][] = [[0, 0, 0, 10, 10], [0.2, 20, 0, 30, 10], [2, 100, 0, 110, 10]];

test("blends between close boxes so the box moves with the robot", () => {
  assert.deepEqual(boxAt(boxes, 0.1), [0.1, 10, 0, 20, 10]);
  assert.deepEqual(boxAt(boxes, 0.2), [0.2, 20, 0, 30, 10]);
});

test("a tracking gap falls back to the nearest box within 0.3 s, else nothing", () => {
  assert.deepEqual(boxAt(boxes, 0.4), boxes[1]);
  assert.equal(boxAt(boxes, 1.0), null);
  assert.deepEqual(boxAt(boxes, 1.8), boxes[2]);
  assert.equal(boxAt(boxes, 5), null);
  assert.equal(boxAt([], 1), null);
});

test("before the first box", () => {
  assert.deepEqual(boxAt(boxes, -0.1), boxes[0]);
});
