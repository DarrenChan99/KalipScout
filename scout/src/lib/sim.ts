// Event outlook: tiers, form and a Monte Carlo of the remaining quals.
// Simulation idea from statcube (github.com/kleongf/statcube) via Darren's kscout dashboard.
import type { Model } from './model';

export type Tier = 'Elite' | 'Strong' | 'Average' | 'Developing';
export const tierOf = (pct: number): Tier => (pct >= 95 ? 'Elite' : pct >= 75 ? 'Strong' : pct >= 40 ? 'Average' : 'Developing');

export interface Outlook {
  /** EPA percentile at this event, 0..100 */
  pct: number;
  tier: Tier;
  /** Alliance scores in played quals, in order */
  scores: number[];
  /** Rank now from played quals (wins, then points); null before a team plays */
  now: number | null;
  /** Mean rank over the simulations */
  pred: number;
  pTop4: number;
}

const SIMS = 2000;

function rng(seed: number) { // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** Rank by wins (ties count half), then total alliance points. */
function rankOf(nums: number[], wins: Map<number, number>, pts: Map<number, number>) {
  const order = [...nums].sort((a, b) => wins.get(b)! - wins.get(a)! || pts.get(b)! - pts.get(a)!);
  return new Map(order.map((n, i) => [n, i + 1]));
}

export function outlook(model: Model): Map<number, Outlook> {
  const nums = model.rows.map((t) => t.num);
  const byEpa = [...model.rows].sort((a, b) => b.epa.tot - a.epa.tot);
  const quals = model.matches.filter((m) => m.quals);
  const wins = new Map(nums.map((n) => [n, 0])), pts = new Map(nums.map((n) => [n, 0]));
  const scores = new Map<number, number[]>(nums.map((n) => [n, []]));
  const add = (n: number, w: number, s: number) => {
    if (!wins.has(n)) return;
    wins.set(n, wins.get(n)! + w);
    pts.set(n, pts.get(n)! + s);
  };
  for (const m of quals.filter((m) => m.played)) {
    const r = m.scoreRed!, b = m.scoreBlue!;
    const wr = r > b ? 1 : r === b ? 0.5 : 0;
    for (const n of m.red) { add(n, wr, r); scores.get(n)?.push(r); }
    for (const n of m.blue) { add(n, 1 - wr, b); scores.get(n)?.push(b); }
  }
  const played = new Set(quals.filter((m) => m.played).flatMap((m) => [...m.red, ...m.blue]));
  const now = rankOf(nums, wins, pts);

  const left = quals.filter((m) => !m.played && m.red.length && m.blue.length);
  const rankSum = new Map(nums.map((n) => [n, 0])), top4 = new Map(nums.map((n) => [n, 0]));
  const r = rng(23346);
  const sims = left.length ? SIMS : 1;
  for (let i = 0; i < sims; i++) {
    const w = new Map(wins), p = new Map(pts);
    for (const m of left) {
      const rs = m.predRed + model.sigma * gauss(r), bs = m.predBlue + model.sigma * gauss(r);
      for (const n of m.red) if (w.has(n)) { w.set(n, w.get(n)! + +(rs > bs)); p.set(n, p.get(n)! + rs); }
      for (const n of m.blue) if (w.has(n)) { w.set(n, w.get(n)! + +(bs >= rs)); p.set(n, p.get(n)! + bs); }
    }
    for (const [n, k] of rankOf(nums, w, p)) {
      rankSum.set(n, rankSum.get(n)! + k);
      if (k <= 4) top4.set(n, top4.get(n)! + 1);
    }
  }

  return new Map(byEpa.map((t, i) => {
    const pct = Math.round(100 * (1 - i / byEpa.length));
    return [t.num, {
      pct, tier: tierOf(pct), scores: scores.get(t.num) ?? [],
      now: played.has(t.num) ? (t.rank ?? now.get(t.num)!) : null,
      pred: rankSum.get(t.num)! / sims, pTop4: top4.get(t.num)! / sims,
    }];
  }));
}
