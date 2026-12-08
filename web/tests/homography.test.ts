import { test } from "node:test";
import assert from "node:assert/strict";
import { solveHomography, apply } from "../lib/homography.ts";

test("4 clicked corners map to the field corners and back", () => {
  const img: [number, number][] = [[200, 900], [1700, 900], [1400, 300], [500, 300]];
  const field: [number, number][] = [[0, 0], [144, 0], [144, 144], [0, 144]];
  const H = solveHomography(img, field);
  img.forEach((p, i) => {
    const [x, y] = apply(H, p);
    assert.ok(Math.abs(x - field[i][0]) < 1e-6 && Math.abs(y - field[i][1]) < 1e-6, `${x},${y}`);
  });
  const Hi = solveHomography(field, img);
  const [cx, cy] = apply(Hi, [72, 72]);
  const [fx, fy] = apply(H, [cx, cy]);
  assert.ok(Math.abs(fx - 72) < 1e-6 && Math.abs(fy - 72) < 1e-6);
});
