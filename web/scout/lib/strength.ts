// Team strength on this season's scale: real OPR for teams with results, else a projection from the
// two prior seasons. Pure, so tests can run it; events.ts fetches the FIRST season stats that feed it.
import { tierOf, type Tier } from './sim.ts';

export interface TeamStat {
  opr: number;            // this season's OPR, or the projection on this season's scale
  rank: number | null;    // world rank this season (null for projections)
  pct: number;            // percentile, 1 = best
  tier: Tier;
  proj?: string;          // set for projections: what they're based on
  parts?: { auto: number; tele: number; eg: number };
}

// Per team: this season's OPR (and parts) and rank, plus the two seasons before, and rookie year.
// [tot, rank, ranked, auto, dc, eg, rank-1, ranked-1, rank-2, ranked-2, rookieYear]
export type Stat = (number | null)[];

/** FIRST season stats (lib/first.ts SeasonStats): team → [opr, rank, auto, teleop+endgame]. Past seasons only need rank. */
export type SeasonRanks = { active: number; s: Record<number, number[] | number> };

// FIRST's schedule only splits out auto, so teleop+endgame is split 75/25 (the usual share of a match).
const TELE = 0.75;

/** Three FIRST seasons → one raw stat per team. `nums` adds teams with no results this season. */
export function buildRaw(cur: SeasonRanks, prev1: SeasonRanks | null, prev2: SeasonRanks | null, nums: number[] = []): Record<number, Stat> {
  const rankIn = (p: SeasonRanks | null, n: number) => { const v = p?.s[n]; return v == null ? null : typeof v === 'number' ? v : v[1]; };
  const out: Record<number, Stat> = {};
  for (const n of new Set([...Object.keys(cur.s).map(Number), ...nums])) {
    const c = cur.s[n];
    const [tot, rank, auto, rest] = Array.isArray(c) ? c : [null, null, null, null];
    const r1 = rankIn(prev1, n), r2 = rankIn(prev2, n);
    out[n] = [tot, rank, tot == null ? null : cur.active, auto, rest == null ? null : rest * TELE, rest == null ? null : rest * (1 - TELE),
      r1, r1 == null ? null : prev1!.active, r2, r2 == null ? null : prev2!.active, null];
  }
  return out;
}

/** One line about a team's strength, for tooltips. */
export function strengthLine(x: TeamStat) {
  return x.proj
    ? `Projected ${x.opr.toFixed(1)} this season (top ${Math.max(1, Math.round(100 * (1 - x.pct)))}%), from ${x.proj}`
    : `Season OPR ${x.opr.toFixed(1)} · #${x.rank} worldwide`;
}

/** Inverse of the standard normal CDF (Acklam's approximation). */
function probit(p: number) {
  p = Math.min(Math.max(p, 1e-6), 1 - 1e-6);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155211304];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const dd = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const q0 = Math.min(p, 1 - p);
  if (q0 < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(q0));
    const x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((dd[0] * q + dd[1]) * q + dd[2]) * q + dd[3]) * q + 1);
    return p < 0.5 ? x : -x;
  }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
const ncdf = (z: number) => 0.5 * (1 + Math.sign(z) * Math.sqrt(1 - Math.exp(-2 * z * z / Math.PI))); // close enough for tiers

/** Percentile from a world rank: 1 is the best team, 0 the last. */
const pctOf = (rank: number, of: number) => 1 - (rank - 0.5) / Math.max(of, rank);

/**
 * Turns raw stats into one strength per team on this season's scale.
 * Teams with results this season use their real OPR. Teams without get a projection:
 * their percentile in past seasons (last season counts most), pulled toward average because teams
 * change a lot between seasons, then read off this season's actual OPR spread at that percentile.
 */
export function toStats(raw: Record<number, Stat>, season: number, active: number) {
  const m = new Map<number, TeamStat | null>();
  const cur = Object.values(raw).filter((r) => r[0] != null);
  const sum = (i: number) => cur.reduce((a, r) => a + (r[i] ?? 0), 0);
  const tot = sum(0) || 1;
  const share = cur.length >= 5 && sum(3) + sum(4) + sum(5) > 0 ? { auto: sum(3) / tot, tele: sum(4) / tot, eg: sum(5) / tot } : { auto: 0.2, tele: 0.6, eg: 0.2 };
  // Percentile → this season's OPR, read off every team with results this season (FIRST stats cover them all)
  const sp = (() => {
    const v = cur.map((r) => r[0]!).sort((a, b) => b - a);
    return v.length >= 10 ? v.map((x, i): [number, number] => [1 - (i + 0.5) / v.length, x]) : [];
  })();
  const at = (p: number) => {
    if (p >= sp[0][0]) return sp[0][1];
    for (let i = 1; i < sp.length; i++) {
      const [p1, v1] = sp[i - 1], [p2, v2] = sp[i];
      if (p >= p2) return v2 + ((v1 - v2) * (p - p2)) / (p1 - p2);
    }
    return sp[sp.length - 1][1];
  };
  for (const [n, r] of Object.entries(raw)) {
    const [v, rank, ranked, auto, dc, eg, r1, c1, r2, c2, rookie] = r;
    if (v != null && rank != null) {
      const pct = pctOf(rank, ranked ?? active);
      m.set(+n, { opr: v, rank, pct, tier: tierOf(100 * pct), parts: auto != null && dc != null && eg != null ? { auto, tele: dc, eg } : undefined });
      continue;
    }
    if (sp.length < 10) { m.set(+n, null); continue; } // too little this season to scale onto
    const p1 = r1 != null && c1 ? pctOf(r1, c1) : null, p2 = r2 != null && c2 ? pctOf(r2, c2) : null;
    let pct: number, basis: string;
    const past = [p1 != null && `${season - 1}: #${r1} of ${c1!.toLocaleString()}`, p2 != null && `${season - 2}: #${r2} of ${c2!.toLocaleString()}`].filter(Boolean).join(', ');
    // Pull toward average on a bell-curve scale: great teams stay great, middling ones drift to the middle
    const z1 = p1 != null ? probit(p1) : null, z2 = p2 != null ? probit(p2) : null;
    if (z1 != null && z2 != null) { pct = ncdf(0.8 * (0.7 * z1 + 0.3 * z2)); basis = past; }
    else if (z1 != null) { pct = ncdf(0.7 * z1); basis = past; }
    else if (z2 != null) { pct = ncdf(0.5 * z2); basis = `${past}; no results last season`; }
    else if (rookie != null && rookie >= season) { pct = 0.3; basis = 'rookie team: typical rookie level'; }
    else { pct = 0.35; basis = 'no results in the last two seasons'; }
    const opr = at(pct);
    m.set(+n, { opr, rank: null, pct, tier: tierOf(100 * pct), proj: basis, parts: { auto: opr * share.auto, tele: opr * share.tele, eg: opr * share.eg } });
  }
  return m;
}
