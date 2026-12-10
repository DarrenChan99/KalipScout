// Match Review overlay helpers. No imports: tested by node --test.

type Box = [t: number, x1: number, y1: number, x2: number, y2: number];

/** Robot box at t. Boxes are stored every 0.2 s, so blend the two around t (if they're close enough to be the same
 *  stretch of tracking); otherwise the nearest within 0.3 s, else null. Drawing just the nearest made the box freeze
 *  and jump, trailing a moving robot. `boxes` sorted by t. */
export function boxAt(boxes: Box[], t: number, maxSpan = 0.5, maxGap = 0.3): Box | null {
  let lo = 0, hi = boxes.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (boxes[mid][0] < t) lo = mid + 1; else hi = mid; }
  const a = boxes[lo - 1], b = boxes[lo]; // a.t < t <= b.t
  if (a && b && b[0] - a[0] <= maxSpan) {
    const k = (t - a[0]) / (b[0] - a[0]);
    return [t, ...([1, 2, 3, 4] as const).map((i) => a[i] + (b[i] - a[i]) * k)] as Box;
  }
  const near = [a, b].filter(Boolean).sort((p, q) => Math.abs(p[0] - t) - Math.abs(q[0] - t))[0];
  return near && Math.abs(near[0] - t) <= maxGap ? near : null;
}
