// Pure geometry behind the Calibration screen (components/Calibrator.tsx). Image pixels throughout.
import type { Box } from "./types.ts";
import type { Pt } from "./homography.ts";

export const HANDLES = ["nw", "ne", "se", "sw"] as const;
export type Handle = (typeof HANDLES)[number];
export const MIN_BOX = 8; // px: anything smaller is an accidental click

export const norm = ([x1, y1, x2, y2]: Box): Box => [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
export const bigEnough = (b: Box) => b[2] - b[0] >= MIN_BOX && b[3] - b[1] >= MIN_BOX;
export const inBox = ([x, y]: Pt, b: Box) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
export const same = (a: Box, b: Box) => a.every((v, i) => v === b[i]);
export const handleAt = (b: Box, h: Handle): Pt => [h.includes("w") ? b[0] : b[2], h.includes("n") ? b[1] : b[3]];

const clamp = (v: number, hi: number) => Math.round(Math.min(hi, Math.max(0, v)));
/** Boxes must stay in the frame: the pipeline slices pixels with them. (Field corners may go outside.) */
export const clampBox = (b: Box, w: number, h: number): Box => [clamp(b[0], w), clamp(b[1], h), clamp(b[2], w), clamp(b[3], h)];

/** Slide a box by (dx, dy), stopping at the frame edge without changing its size. */
export function moveBox(b: Box, dx: number, dy: number, w: number, h: number): Box {
  const x = Math.min(w - b[2], Math.max(-b[0], dx)), y = Math.min(h - b[3], Math.max(-b[1], dy));
  return clampBox([b[0] + x, b[1] + y, b[2] + x, b[3] + y], w, h);
}

/** Drag one corner of a box to p; the opposite corner stays put. */
export function resizeBox(b: Box, handle: Handle, p: Pt, w: number, h: number): Box {
  const [x1, y1, x2, y2] = b;
  return clampBox(norm([handle.includes("w") ? p[0] : x1, handle.includes("n") ? p[1] : y1,
    handle.includes("w") ? x2 : p[0], handle.includes("n") ? y2 : p[1]]), w, h);
}

const union = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

/** Whole-hive box: both cells, padded 10%. */
export function autoCrop(a: Box, b: Box, w: number, h: number): Box {
  const u = union(a, b), px = (u[2] - u[0]) * 0.1, py = (u[3] - u[1]) * 0.1;
  return clampBox([u[0] - px, u[1] - py, u[2] + px, u[3] + py], w, h);
}

/** Preview of the pipeline's hive zone: hive + cells, grown by ZONE_GROW_R (kscout/shots.py) typical ball radii. */
export function hiveZone(crop: Box, a: Box, b: Box, w: number): Box {
  const u = union(union(a, b), crop), g = 3 * (w / 160);
  return [u[0] - g, u[1] - g, u[2] + g, u[3] + g];
}

/** Share of the field floor (1-inch grid) inside the picture. `h` maps field inches -> image px with h33 = 1, so the
 * (0,0) corner has w = 1 and anything in front of the camera has w > 0. Same rule as kscout calib.field_visible. */
export function visibleShare(h: number[], w: number, ht: number, field = 144): number {
  let n = 0, tot = 0;
  for (let fy = 0.5; fy < field; fy++) for (let fx = 0.5; fx < field; fx++) {
    tot++;
    const d = h[6] * fx + h[7] * fy + h[8];
    if (d <= 0) continue;
    const x = (h[0] * fx + h[1] * fy + h[2]) / d, y = (h[3] * fx + h[4] * fy + h[5]) / d;
    if (x >= 0 && x < w && y >= 0 && y < ht) n++;
  }
  return n / tot;
}
