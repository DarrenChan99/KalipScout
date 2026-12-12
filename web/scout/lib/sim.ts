// Event outlook: tiers, form and a Monte Carlo of the remaining quals.
// Simulation idea from statcube (github.com/kleongf/statcube) via Darren's kscout dashboard.
import type { Model } from './model';

export type Tier = 'Elite' | 'Strong' | 'Average' | 'Developing';
export const tierOf = (pct: number): Tier => (pct >= 95 ? 'Elite' : pct >= 75 ? 'Strong' : pct >= 40 ? 'Average' : 'Developing');
// Tier chips (spec 012 FR-5): purple, with an icon. Crown/bolt/dot are filled; the sprout is stroked.
export const TIER_ICON = {
  crown: 'M3 8l4.5 4L12 4.5 16.5 12 21 8l-2 11H5Z',
  bolt: 'M13.5 2 4 14h7l-1.5 8L19 10h-7Z',
  dot: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
  sprout: 'M12 21v-9M12 12C12 8 9 6 4 6c0 4 3 6 8 6M12 10c0-3 2.5-5 7-5 0 3.5-2.5 5-7 5',
};
export type TierLook = { icon: string; stroke: boolean; fg: string; bg: string; ring: string | null };
const REST = { fg: '#A1A1AA', bg: '#232328', ring: null };
export const tierLook = (t: Tier): TierLook =>
  t === 'Elite' ? { icon: TIER_ICON.crown, stroke: false, fg: '#E6DEFF', bg: 'rgba(199,184,255,0.22)', ring: '#B9A6FF' }
  : t === 'Strong' ? { icon: TIER_ICON.bolt, stroke: false, fg: '#B5A3FF', bg: 'rgba(132,102,255,0.16)', ring: null }
  : t === 'Average' ? { icon: TIER_ICON.dot, stroke: false, ...REST }
  : { icon: TIER_ICON.sprout, stroke: true, ...REST };

// EPA chip background (spec 012 FR-4): lavender, lighter = higher. Text on it is always #15112B.
const EPA_LO = [146, 126, 236], EPA_HI = [230, 224, 255];
/** Chip colour for a percentile, 0 = worst, 100 = best. */
export function epaColor(pct: number) {
  const p = Math.min(1, Math.max(0, pct / 100));
  return `rgb(${EPA_LO.map((v, j) => Math.round(v + (EPA_HI[j] - v) * p)).join(' ')})`;
}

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
