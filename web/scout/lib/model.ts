// EPA (expected points added), adapted from Statbotics' EPA idea to FTC's 2-team alliances.
import type { Alliance, RawAlliance, RawEvent, RawMatch } from './api';

export interface Comp {
  tot: number;
  auto: number;
  tele: number;
  eg: number;
}
const KEYS: (keyof Comp)[] = ['tot', 'auto', 'tele', 'eg'];
const comp = (s: RawAlliance): Comp => ({ tot: s.np, auto: s.auto, eg: s.eg, tele: s.np - s.auto - s.eg });

export interface TeamRow {
  num: number;
  name: string;
  rank: number | null;
  /** FIRST's ranking score and first tiebreaker (see rankLabels); null until FIRST posts rankings. */
  rs: number | null;
  tb: number | null;
  w: number;
  l: number;
  t: number;
  n: number; // matches that updated EPA
  epa: Comp;
  hist: number[];
  /** What this team added each played match: alliance score (no penalties) minus its partners' EPAs going in. */
  contrib: number[];
  /** How erratic those are: their standard deviation in points (null under 3 matches). */
  swing: number | null;
  opr: number | null;
  sos: number | null; // 0..1, 0.5 = average, higher = harder
  sosN: number;
  sosEW: number; // expected wins for an average team in this team's slots
  epaRank: number;
}

export interface MatchRow {
  key: string;
  label: string;
  short: string;
  quals: boolean;
  red: number[];
  blue: number[];
  played: boolean;
  scoreRed: number | null;
  scoreBlue: number | null;
  rpRed: boolean[] | null;
  rpBlue: boolean[] | null;
  predRed: number; // pre-match prediction (no penalties)
  predBlue: number;
  pRed: number; // pre-match chance red wins
  npRed: number | null; // scores without penalties
  npBlue: number | null;
  sched: number | null; // scheduled start (ms)
  actual: number | null; // actual start (ms), when FIRST has it
  raw: RawMatch;
}

export interface Model {
  ev: RawEvent;
  teams: Map<number, TeamRow>;
  rows: TeamRow[];
  matches: MatchRow[];
  played: number;
  acc: number | null;
  graded: number;
  meanAlliance: number;
  sigma: number;
}

const ms = (t?: string | null) => (t ? Date.parse(t) || null : null);

const LV: Record<string, number> = { Quals: 0, DoubleElim: 1, Semis: 1, Finals: 2 };

// Normal CDF (Abramowitz–Stegun)
export function phi(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-(z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

function label(m: RawMatch) {
  if (m.tournamentLevel === 'Quals') return { label: `Qual ${m.matchNum}`, short: `Q${m.matchNum}` };
  if (m.tournamentLevel === 'Finals') return { label: `Final ${m.matchNum}`, short: `F${m.matchNum}` };
  return { label: `Match ${m.series || m.matchNum}`, short: `M${m.series || m.matchNum}` };
}

/** prior: each team's starting EPA (season strength on this game's scale); without it everyone starts at half the event average. */
export function computeModel(ev: RawEvent, prior?: Map<number, Comp>): Model {
  const sorted = [...ev.matches].sort(
    (a, b) =>
      LV[a.tournamentLevel] - LV[b.tournamentLevel] || a.series - b.series || a.matchNum - b.matchNum || a.id - b.id,
  );
  const isPlayed = (m: RawMatch) => m.hasBeenPlayed && !!m.scores?.red;
  const played = sorted.filter(isPlayed);

  const all = played.flatMap((m) => [comp(m.scores!.red), comp(m.scores!.blue)]);
  const mean: Comp = { tot: 0, auto: 0, tele: 0, eg: 0 };
  for (const k of KEYS) mean[k] = all.length ? all.reduce((a, c) => a + c[k], 0) / all.length : 0;
  const sd = all.length > 1 ? Math.sqrt(all.reduce((a, c) => a + (c.tot - mean.tot) ** 2, 0) / (all.length - 1)) : 10;

  const teams = new Map<number, TeamRow>();
  const team = (num: number, name = '', stats: RawEvent['teams'][0]['stats'] = null) => {
    let t = teams.get(num);
    if (!t) {
      const p = prior?.get(num);
      const e: Comp = p ? { ...p } : { tot: mean.tot / 2, auto: mean.auto / 2, tele: mean.tele / 2, eg: mean.eg / 2 };
      t = {
        num, name, rank: stats?.rank ?? null, rs: stats?.rs ?? null, tb: stats?.tb ?? null, w: stats?.wins ?? -1, l: stats?.losses ?? 0, t: stats?.ties ?? 0,
        n: 0, epa: e, hist: [e.tot], contrib: [], swing: null, opr: null, sos: null, sosN: 0, sosEW: 0, epaRank: 0,
      };
      teams.set(num, t);
    }
    return t;
  };
  for (const t of ev.teams) team(t.teamNumber, t.team?.name ?? '', t.stats);

  let sq = 0, cnt = 0, right = 0, graded = 0;
  const sigma = () => (cnt >= 10 ? Math.sqrt(sq / cnt) : sd);
  const side = (m: RawMatch, a: Alliance, skipNoShow = true) =>
    m.teams.filter((x) => x.alliance === a && !(skipNoShow && x.noShow)).map((x) => team(x.teamNumber));
  const sum = (T: TeamRow[]) => T.reduce((a, t) => a + t.epa.tot, 0);

  const out: MatchRow[] = [];
  for (const m of sorted) {
    const R = side(m, 'Red'), B = side(m, 'Blue');
    const predRed = sum(R), predBlue = sum(B);
    const pRed = phi((predRed - predBlue) / (sigma() * Math.SQRT2));
    const p = isPlayed(m);
    const s = m.scores;
    const rp = (x: RawAlliance | undefined) =>
      x && x.rpA != null ? [!!x.rpA, !!x.rpB, !!x.rpC] : null;
    out.push({
      key: `${m.tournamentLevel}-${m.id}`, ...label(m), quals: m.tournamentLevel === 'Quals',
      red: m.teams.filter((x) => x.alliance === 'Red').map((x) => x.teamNumber),
      blue: m.teams.filter((x) => x.alliance === 'Blue').map((x) => x.teamNumber),
      played: p, scoreRed: p ? s!.red.total : null, scoreBlue: p ? s!.blue.total : null,
      rpRed: p ? rp(s!.red) : null, rpBlue: p ? rp(s!.blue) : null,
      predRed, predBlue, pRed, npRed: p ? s!.red.np : null, npBlue: p ? s!.blue.np : null,
      sched: ms(m.scheduledStartTime), actual: ms(m.actualStartTime), raw: m,
    });
    if (!p) continue;
    const ar = s!.red.total, ab = s!.blue.total;
    if (ar !== ab && predRed !== predBlue) {
      graded++;
      if (predRed > predBlue === ar > ab) right++;
    }
    for (const [T, sc] of [[R, comp(s!.red)], [B, comp(s!.blue)]] as const) {
      if (!T.length) continue;
      const pred: Comp = { tot: 0, auto: 0, tele: 0, eg: 0 };
      for (const k of KEYS) pred[k] = T.reduce((a, t) => a + t.epa[k], 0);
      sq += (sc.tot - pred.tot) ** 2;
      cnt++;
      for (const t of T) t.contrib.push(sc.tot - (pred.tot - t.epa.tot)); // before this match moves anyone's EPA
      for (const t of T) {
        let K = t.n < 6 ? 0.5 - (0.17 * t.n) / 6 : 0.33;
        if (m.tournamentLevel !== 'Quals') K /= 2;
        for (const k of KEYS) t.epa[k] += (K * (sc[k] - pred[k])) / T.length;
        t.n++;
        t.hist.push(t.epa.tot);
      }
    }
  }

  for (const t of teams.values()) t.swing = sdOf(t.contrib);

  // Upcoming matches use the latest EPAs, not the ones from when the loop passed them.
  for (const r of out) {
    if (r.played) continue;
    r.predRed = sum(side(r.raw, 'Red', false));
    r.predBlue = sum(side(r.raw, 'Blue', false));
    r.pRed = phi((r.predRed - r.predBlue) / (sigma() * Math.SQRT2));
  }

  const rows = [...teams.values()];
  const quals = played.filter((m) => m.tournamentLevel === 'Quals');

  // W-L-T fallback when FIRST has no rankings yet
  for (const t of rows) {
    if (t.w >= 0) continue;
    t.w = 0;
    for (const m of quals) {
      const me = m.teams.find((x) => x.teamNumber === t.num);
      if (!me) continue;
      const a = me.alliance === 'Red' ? m.scores!.red.total : m.scores!.blue.total;
      const b = me.alliance === 'Red' ? m.scores!.blue.total : m.scores!.red.total;
      if (a > b) t.w++;
      else if (a < b) t.l++;
      else t.t++;
    }
  }

  // OPR: least squares over qualification alliances (no penalties)
  if (quals.length) {
    const ids = rows.map((t) => t.num), idx = new Map(ids.map((n, i) => [n, i])), N = ids.length;
    const A = Array.from({ length: N }, () => new Float64Array(N)), y = new Float64Array(N);
    for (const m of quals)
      for (const a of ['Red', 'Blue'] as const) {
        const ts = m.teams.filter((x) => x.alliance === a && !x.noShow).map((x) => idx.get(x.teamNumber)!);
        const sc = (a === 'Red' ? m.scores!.red : m.scores!.blue).np;
        for (const i of ts) {
          y[i] += sc;
          for (const j of ts) A[i][j] += 1;
        }
      }
    for (let i = 0; i < N; i++) A[i][i] += 1e-3;
    const x = solve(A, y);
    rows.forEach((t, i) => (t.opr = x[i]));
  }

  // Strength of schedule: an average team in this team's slot, same partner and opponents.
  const avgE = rows.reduce((a, t) => a + t.epa.tot, 0) / (rows.length || 1);
  const sg = sigma() * Math.SQRT2;
  const qualAll = sorted.filter((m) => m.tournamentLevel === 'Quals' && m.teams.length);
  for (const t of rows) {
    let ew = 0, k = 0;
    for (const m of qualAll) {
      const me = m.teams.find((x) => x.teamNumber === t.num);
      if (!me) continue;
      const mine = m.teams.filter((x) => x.alliance === me.alliance && x.teamNumber !== t.num)
        .reduce((a, x) => a + team(x.teamNumber).epa.tot, 0) + avgE;
      const opp = m.teams.filter((x) => x.alliance !== me.alliance).reduce((a, x) => a + team(x.teamNumber).epa.tot, 0);
      ew += phi((mine - opp) / sg);
      k++;
    }
    t.sos = k ? 1 - ew / k : null;
    t.sosN = k;
    t.sosEW = ew;
  }

  [...rows].sort((a, b) => b.epa.tot - a.epa.tot).forEach((t, i) => (t.epaRank = i + 1));

  return {
    ev, teams, rows, matches: out, played: played.length, acc: graded ? right / graded : null, graded,
    meanAlliance: mean.tot, sigma: sigma(),
  };
}

export function solve(A: Float64Array[], b: Float64Array) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-9;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / d;
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-9));
}

/** Sample standard deviation; null under 3 values (too few to call a team steady or erratic). */
export function sdOf(v: number[]) {
  if (v.length < 3) return null;
  const m = v.reduce((a, x) => a + x, 0) / v.length;
  return Math.sqrt(v.reduce((a, x) => a + (x - m) ** 2, 0) / (v.length - 1));
}

/** Steady / Mixed / Erratic, against the other teams at this event (so a high-scoring game doesn't read as erratic). */
export function swingWord(swing: number | null, all: (number | null)[]) {
  if (swing == null) return null;
  const v = all.filter((x): x is number => x != null).sort((a, b) => a - b);
  if (v.length < 4) return null;
  const below = v.filter((x) => x < swing).length / (v.length - 1 || 1); // 0 = steadiest here, 1 = most erratic
  return { word: below <= 0.33 ? 'Steady' : below >= 0.67 ? 'Erratic' : 'Mixed', below };
}

export const fmt = (x: number | null | undefined) => (x == null || !isFinite(x) ? '–' : (Math.round(x * 10) / 10).toFixed(1));
export const sosWord = (s: number) => (s >= 0.58 ? 'Hard' : s <= 0.42 ? 'Easy' : 'Average');
