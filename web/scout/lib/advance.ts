// Advancement points (Competition Manual section 4) and the pick that earns the most of them.
//
// Advancement points = qualification rank points (2–16) + alliance selection (21 − alliance number)
//   + playoff finish (40 / 20 / 10 / 5 for 1st–4th) + judged awards.
// Once you're an alliance lead, only the playoff part depends on who you pick. So for each robot you could pick:
//   expected advancement = (21 − our alliance #) + Σ P(we finish in place k) × playoff points(k)
// P(finish) comes from FIRST's double-elimination bracket (section 13.7), each match won with
// phi((our EPA − their EPA) / (σ√2)), the same chance the rest of the app uses.

export const ALPHA = 1.07;
export const PLAYOFF_POINTS = [40, 20, 10, 5]; // 1st, 2nd, 3rd, 4th
export const selectionPoints = (alliance: number) => 21 - alliance;
export const playoffPoints = (place: number) => PLAYOFF_POINTS[place - 1] ?? 0;

/** Table 13-2: playoff alliances by teams in quals. */
export const allianceCount = (teams: number) => (teams <= 10 ? 2 : teams <= 20 ? 4 : teams <= 40 ? 6 : 8);

function erf(x: number) {
  // Abramowitz & Stegun 7.1.26 is too coarse for the ceilings below; this series/continued-fraction pair is good to ~1e-12.
  const ax = Math.abs(x);
  let r: number;
  if (ax < 2.5) {
    let sum = ax, term = ax;
    for (let n = 1; n < 80; n++) { term *= -ax * ax / n; sum += term / (2 * n + 1); if (Math.abs(term) < 1e-17) break; }
    r = (2 / Math.sqrt(Math.PI)) * sum;
  } else {
    let f = 0;
    for (let n = 60; n >= 1; n--) f = n / 2 / (ax + f);
    r = 1 - Math.exp(-ax * ax) / Math.sqrt(Math.PI) / (ax + f);
  }
  return x < 0 ? -r : r;
}
export function erfinv(y: number) {
  if (y <= -1) return -Infinity;
  if (y >= 1) return Infinity;
  // Start from Winitzki's approximation, then polish with Newton steps.
  const a = 0.147, l = Math.log(1 - y * y), t = 2 / (Math.PI * a) + l / 2;
  let x = Math.sign(y) * Math.sqrt(Math.sqrt(t * t - l / a) - t);
  for (let i = 0; i < 4; i++) x -= (erf(x) - y) / ((2 / Math.sqrt(Math.PI)) * Math.exp(-x * x));
  return x;
}

/** Section 4.1.1: ⌈ InvERF((N − 2R + 2) / (αN)) × 7 / InvERF(1/α) + 9 ⌉, 2–16 points. */
export function qualPoints(rank: number, teams: number) {
  const v = erfinv((teams - 2 * rank + 2) / (ALPHA * teams)) * (7 / erfinv(1 / ALPHA)) + 9;
  return Math.ceil(v - 1e-9);
}

// Brackets (section 13.7). A side is a seed ('A3'), a winner ('W2') or a loser ('L4') of an earlier match.
// `out` is the place a match's loser finishes in (null: drops to the lower bracket). The last match is the
// grand final: the upper-bracket winner (second side) must lose twice.
type Match = { a: string; b: string; out: number | null };
const BRACKETS: Record<number, Match[]> = {
  4: [
    { a: 'A1', b: 'A4', out: null }, { a: 'A2', b: 'A3', out: null },
    { a: 'L1', b: 'L2', out: 4 }, { a: 'W1', b: 'W2', out: null },
    { a: 'L4', b: 'W3', out: 3 }, { a: 'W5', b: 'W4', out: 2 },
  ],
  6: [
    { a: 'A4', b: 'A5', out: null }, { a: 'A3', b: 'A6', out: null },
    { a: 'A1', b: 'W1', out: null }, { a: 'A2', b: 'W2', out: null },
    { a: 'L3', b: 'L2', out: 5 }, { a: 'L4', b: 'L1', out: 5 },
    { a: 'W3', b: 'W4', out: null }, { a: 'W6', b: 'W5', out: 4 },
    { a: 'L7', b: 'W8', out: 3 }, { a: 'W9', b: 'W7', out: 2 },
  ],
  8: [
    { a: 'A1', b: 'A8', out: null }, { a: 'A4', b: 'A5', out: null }, { a: 'A2', b: 'A7', out: null }, { a: 'A3', b: 'A6', out: null },
    { a: 'L1', b: 'L2', out: 7 }, { a: 'L3', b: 'L4', out: 7 },
    { a: 'W1', b: 'W2', out: null }, { a: 'W3', b: 'W4', out: null },
    { a: 'L7', b: 'W6', out: 5 }, { a: 'L8', b: 'W5', out: 5 },
    { a: 'W7', b: 'W8', out: null }, { a: 'W10', b: 'W9', out: 4 },
    { a: 'L11', b: 'W12', out: 3 }, { a: 'W13', b: 'W11', out: 2 },
  ],
};

/**
 * Chance each alliance finishes in each place. strength[i] is alliance i+1's predicted score;
 * pWin(x, y) is the chance a side with strength x beats y. Returns rows of P(place 1..n), one per alliance.
 */
export function placeOdds(strength: number[], pWin: (x: number, y: number) => number): number[][] {
  const n = strength.length;
  const out = strength.map(() => new Array(n + 1).fill(0));
  if (n === 2) {
    // Finals only: best 2 of 3
    const p = pWin(strength[0], strength[1]), p3 = p * p * (3 - 2 * p);
    out[0][1] = p3; out[0][2] = 1 - p3; out[1][1] = 1 - p3; out[1][2] = p3;
    return out.map((r) => r.slice(1));
  }
  const ms = BRACKETS[n];
  if (!ms) throw new Error(`no ${n}-alliance bracket`);
  const W: number[] = [], L: number[] = [];
  const side = (s: string) => (s[0] === 'A' ? +s.slice(1) - 1 : s[0] === 'W' ? W[+s.slice(1) - 1] : L[+s.slice(1) - 1]);
  const walk = (i: number, prob: number, place: number[]) => {
    if (i === ms.length - 1) {
      // Grand final: b is the upper winner; a (from the lower bracket) has to beat it twice.
      const a = side(ms[i].a), b = side(ms[i].b);
      const pa = pWin(strength[a], strength[b]), aWins = pa * pa;
      out[a][1] += prob * aWins; out[b][2] += prob * aWins;
      out[b][1] += prob * (1 - aWins); out[a][2] += prob * (1 - aWins);
      for (let t = 0; t < n; t++) if (place[t]) out[t][place[t]] += prob;
      return;
    }
    const a = side(ms[i].a), b = side(ms[i].b), pa = pWin(strength[a], strength[b]);
    for (const [win, lose, p] of [[a, b, pa], [b, a, 1 - pa]] as const) {
      if (p <= 0) continue;
      W[i] = win; L[i] = lose;
      const pl = place.slice();
      if (ms[i].out != null) pl[lose] = ms[i].out!;
      walk(i + 1, prob * p, pl);
    }
  };
  walk(0, 1, new Array(n).fill(0));
  return out.map((r) => r.slice(1));
}

export const expectedPlayoff = (odds: number[]) => odds.reduce((a, p, k) => a + p * playoffPoints(k + 1), 0);

export interface PickOption {
  team: number;
  /** Selection + expected playoff advancement points for our team (and the same for the robot we pick). */
  points: number;
  playoff: number;
  win: number; // chance we win the event
  alliance: number; // our alliance's predicted score (EPA sum)
}
export interface PickPlan {
  alliance: number; // our alliance number
  alliances: number;
  selection: number; // 21 − alliance
  /** Teams the alliances ahead of us are expected to take (captains and their picks), in order. */
  gone: number[];
  options: PickOption[];
}

/**
 * Who to pick for the most advancement points.
 * order: teams in rank order (captains come from the top). epa: team → predicted points.
 * We lead alliance `alliance`; every other lead picks the highest-EPA team left. `unavailable` (declined
 * or already on an alliance) can't be picked by anyone.
 */
export function bestPicks(o: {
  us: number; alliance: number; alliances: number; order: number[]; epa: (n: number) => number;
  pWin: (x: number, y: number) => number; unavailable?: Set<number>;
}): PickPlan {
  const { us, alliance: k, alliances: n } = o;
  const off = o.unavailable ?? new Set<number>();
  const pool = o.order.filter((t) => t !== us && !off.has(t));
  const best = (taken: Set<number>) => pool.filter((t) => !taken.has(t)).sort((a, b) => o.epa(b) - o.epa(a))[0];
  const lead = (taken: Set<number>) => pool.find((t) => !taken.has(t));
  // Alliances ahead of us: lead = highest-ranked team left, picks the best robot left.
  const taken = new Set<number>(), ahead: [number, number][] = [];
  for (let i = 1; i < k; i++) {
    const c = lead(taken); if (c == null) break; taken.add(c);
    const p = best(taken); if (p != null) taken.add(p);
    ahead.push([c, p ?? c]);
  }
  const gone = ahead.flat();
  const options: PickOption[] = [];
  for (const pick of pool.filter((t) => !taken.has(t))) {
    const t2 = new Set(taken); t2.add(pick);
    const all: [number, number][] = [...ahead, [us, pick]];
    for (let i = k + 1; i <= n; i++) {
      const c = lead(t2); if (c == null) break; t2.add(c);
      const p = best(t2); if (p != null) t2.add(p);
      all.push([c, p ?? c]);
    }
    if (all.length < n) continue; // not enough teams for a full bracket
    const strength = all.map(([a, b]) => o.epa(a) + (a === b ? 0 : o.epa(b)));
    const odds = placeOdds(strength, o.pWin)[k - 1];
    const playoff = expectedPlayoff(odds);
    options.push({ team: pick, points: selectionPoints(k) + playoff, playoff, win: odds[0], alliance: strength[k - 1] });
  }
  options.sort((a, b) => b.points - a.points || b.alliance - a.alliance);
  return { alliance: k, alliances: n, selection: selectionPoints(k), gone, options };
}
