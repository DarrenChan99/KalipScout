// Score a run's shots against a person's ground-truth taps (010). No imports: tested by node --test.

export type TruthShot = { id: number; t: number; slot: string | null; scored: boolean };
export type TruthTap = { id: number; t: number; kind: "scored" | "missed"; slot: string | null };
export type Score = {
  taps: number; shots: number; found: number; recall: number | null; precision: number | null;
  scoredError: number;            // detected scored - tapped scored (+ = the model counts too many)
  outcomeRight: number | null;    // found shots whose scored/missed agrees with the tap
  offset: number | null;          // median shot.t - tap.t, s (+ = detections late)
  robotRight: number | null;      // found shots on the robot the tap named, over taps that named one
  falseShots: TruthShot[]; missedTaps: TruthTap[];
};

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const ratio = (a: number, b: number) => (b ? a / b : null);

/** Stretch of the match that was tapped: first tap to last, ± tol. Shots outside it aren't judged (tapping 30 s of a
 *  match mustn't call every other shot false). null = no taps. */
export const tappedSpan = (taps: TruthTap[], tol = 0.5): [number, number] | null =>
  taps.length ? [Math.min(...taps.map((p) => p.t)) - tol, Math.max(...taps.map((p) => p.t)) + tol] : null;

/** One shot per tap, nearest in time first, within ±tol s, over the tapped span only. */
// ponytail: greedy pairing can swap balls inside a dense volley (totals stay right); Hungarian if per-shot pairing matters
export function score(allShots: TruthShot[], taps: TruthTap[], tol = 0.5): Score {
  const span = tappedSpan(taps, tol);
  const shots = span ? allShots.filter((s) => s.t >= span[0] && s.t <= span[1]) : [];
  const pairs: [number, number, number][] = [];
  shots.forEach((s, i) => taps.forEach((p, j) => { const d = Math.abs(s.t - p.t); if (d <= tol) pairs.push([d, i, j]); }));
  pairs.sort((a, b) => a[0] - b[0]);
  const si = new Set<number>(), tj = new Set<number>(), found: [TruthShot, TruthTap][] = [];
  for (const [, i, j] of pairs) if (!si.has(i) && !tj.has(j)) { si.add(i); tj.add(j); found.push([shots[i], taps[j]]); }
  const named = found.filter(([, p]) => p.slot);
  return {
    taps: taps.length, shots: shots.length, found: found.length,
    recall: ratio(found.length, taps.length), precision: ratio(found.length, shots.length),
    scoredError: shots.filter((s) => s.scored).length - taps.filter((p) => p.kind === "scored").length,
    outcomeRight: ratio(found.filter(([s, p]) => s.scored === (p.kind === "scored")).length, found.length),
    offset: median(found.map(([s, p]) => s.t - p.t)),
    robotRight: ratio(named.filter(([s, p]) => s.slot === p.slot).length, named.length),
    falseShots: shots.filter((_, i) => !si.has(i)), missedTaps: taps.filter((_, j) => !tj.has(j)),
  };
}
