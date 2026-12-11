import { test } from "node:test";
import assert from "node:assert/strict";
import { autoCrop, clampBox, hiveZone, moveBox, resizeBox } from "../lib/calib.ts";

test("moving a box keeps its size and stops at the frame edge", () => {
  assert.deepEqual(moveBox([10, 10, 50, 30], 5, 5, 100, 100), [15, 15, 55, 35]);
  assert.deepEqual(moveBox([10, 10, 50, 30], -99, 999, 100, 100), [0, 80, 40, 100]);
});

test("resizing holds the opposite corner, even dragged past it", () => {
  assert.deepEqual(resizeBox([10, 10, 50, 30], "se", [70, 60], 100, 100), [10, 10, 70, 60]);
  assert.deepEqual(resizeBox([10, 10, 50, 30], "nw", [80, 20], 100, 100), [50, 20, 80, 30]);
});

test("auto crop pads the two cells and never leaves the frame", () => {
  assert.deepEqual(autoCrop([100, 100, 200, 150], [150, 150, 300, 200], 1000, 1000), [80, 90, 320, 210]);
  assert.deepEqual(autoCrop([0, 0, 100, 100], [0, 0, 100, 100], 105, 1000), [0, 0, 105, 110]);
  assert.deepEqual(clampBox([-5, 3.4, 9, 9], 8, 8), [0, 3, 8, 8]);
});

test("zone covers cells that stick out of the hive box", () => {
  const z = hiveZone([100, 100, 200, 200], [90, 150, 120, 180], [150, 150, 230, 260], 1600);
  assert.deepEqual(z, [60, 70, 260, 290]);
});

test("visible share: whole field in frame is 1, field half below the frame is about half", async () => {
  const { visibleShare } = await import("../lib/calib.ts");
  const { solveHomography } = await import("../lib/homography.ts");
  const F: [number, number][] = [[0, 0], [144, 0], [144, 144], [0, 144]];
  const full = solveHomography(F, [[0, 360], [640, 360], [640, 0], [0, 0]]);
  assert.ok(visibleShare(full, 640, 360) > 0.99);
  const half = solveHomography(F, [[0, 720], [640, 720], [640, 0], [0, 0]]);
  const v = visibleShare(half, 640, 360);
  assert.ok(v > 0.45 && v < 0.55, String(v));
});
