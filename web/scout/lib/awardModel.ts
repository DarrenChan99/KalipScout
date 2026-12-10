// Award predictor (specs/008-award-predictor, specs/009-award-joint-model): how likely each team at an event is to win
// each judged award, from past awards. A team's score z per award is a weighted sum of its record. Awards are drawn in
// JUDGED order, each among teams that haven't won one yet, with odds proportional to e^z; the weights were fitted on
// exactly that draw (a sequential logit). Each simulated run adds one N(0, sd²) draw to all of a team's scores.
// JSR (Judged Strength Rating) is a team's average z: 0 for a returning team with no awards. Marked winners (what-if)
// are fixed by importance sampling. Weights come from scripts/awards_fit.py, whose features must match `features` here
// (tests/awards.test.ts checks). Pure: no network, no React.

/** season, code, start date, type, team numbers, and judged awards as [type, placement, team]. */
export type AwardEvent = { season: number; code: string; start: string; type: string; teams: number[]; awards: [string, number, number][] };
export type AwardModel = {
  fitted: string; weights: { shared: number[]; dev: Record<string, number[]> }; sigma0?: number;
  backtest: Record<string, { n: number; top3: number; random3: number }>; events: AwardEvent[];
};
export type Target = Pick<AwardEvent, 'season' | 'code' | 'start' | 'type' | 'teams'>;
export type PastAward = { season: number; code: string; award: string; placement: number };
/** any: chance of any judged award (also expected awards, since a team wins at most one). by: chance of each.
 * jsr ± sd: Judged Strength Rating. lean: z − jsr per award. noInspire: already won Inspire this season.
 * isNew: never at a NorCal event before. */
export type TeamChance = { team: number; any: number; by: Record<string, number>; jsr: number; sd: number; lean: Record<string, number>;
  noInspire: boolean; isNew: boolean; past: PastAward[] };
/** close: history can't tell teams apart for this award. top: its contenders. fixed: marked or posted winners applied.
 * impossible: no outcome fits the marks. */
export type Prediction = { awards: { award: string; close: boolean; top: { team: number; p: number }[] }[]; teams: TeamChance[];
  fixed: Record<string, number>; impossible: boolean; ess: number };

/** Judged awards, in the order they're drawn. */
export const JUDGED = ['Inspire', 'Think', 'Connect', 'Innovate', 'Control', 'Design', 'Reach', 'Sustain', 'Motivate'];
const PLACE: Record<number, number> = { 1: 1, 2: 0.5, 3: 0.25 };
const DECAY = 0.5, RUNS = 2000;

export const isAwardEvent = (type: string) => type === 'Qualifier' || type === 'LeagueTournament' || type === 'Championship';

/** The judged awards given that season, or the season before if there are none yet. */
export function awardsGiven(history: AwardEvent[], season: number): string[] {
  for (const s of [season, season - 1]) {
    const given = new Set(history.filter((e) => e.season === s).flatMap((e) => e.awards.filter((a) => a[1] === 1).map((a) => a[0])));
    const list = JUDGED.filter((a) => given.has(a));
    if (list.length) return list;
  }
  return [];
}

/** What's known going into the target event: earlier dates only, and only events whose awards are in. */
function record(history: AwardEvent[], target: Target) {
  const won = new Map<string, number>(), judged = new Map<number, number>(), seen = new Map<number, number>(), now = new Map<number, number>();
  const inspired = new Set<number>(), past = new Map<number, PastAward[]>();
  const add = <K,>(m: Map<K, number>, k: K, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const e of history) {
    if (e.start >= target.start || !isAwardEvent(e.type) || !e.awards.length) continue;
    const d = DECAY ** (target.season - e.season);
    for (const t of new Set(e.teams)) add(seen, t, d);
    for (const [award, placement, team] of e.awards) {
      const v = PLACE[placement] ?? 0;
      add(won, `${team}:${award}`, v * d);
      add(judged, team, v * d);
      if (e.season === target.season) add(now, team, v);
      if (award === 'Inspire' && placement === 1 && e.season === target.season && e.type !== 'Championship') inspired.add(team);
      past.set(team, [{ season: e.season, code: e.code, award, placement }, ...(past.get(team) ?? [])]);
    }
  }
  return { won, judged, seen, now, inspired, past };
}
type Rec = ReturnType<typeof record>;

function features(r: Rec, team: number, award: string): number[] {
  const j = r.judged.get(team) ?? 0, seen = r.seen.get(team) ?? 0;
  return [Math.log1p(r.won.get(`${team}:${award}`) ?? 0), Math.log1p(j), Math.log1p(r.won.get(`${team}:Inspire`) ?? 0),
    j / (seen + 2), Math.log1p(r.now.get(team) ?? 0), seen ? 0 : 1];
}

const score = (model: AwardModel, r: Rec, team: number, award: string) =>
  features(r, team, award).reduce((s, x, i) => s + x * (model.weights.shared[i] + (model.weights.dev[award]?.[i] ?? 0)), 0);
const barredFrom = (r: Rec, target: Target) => (t: number) => target.type !== 'Championship' && r.inspired.has(t);

function oddsFrom(model: AwardModel, r: Rec, target: Target, award: string): Map<number, number> {
  const teams = [...new Set(target.teams)], barred = barredFrom(r, target);
  const raw = teams.map((t) => (award === 'Inspire' && barred(t) ? 0 : Math.exp(score(model, r, t, award))));
  const sum = raw.reduce((a, b) => a + b, 0);
  return new Map(teams.map((t, i) => [t, sum ? raw[i] / sum : 0]));
}

/** Each team's odds at one award, before the one-award-per-team rule. */
export function awardOdds(model: AwardModel, history: AwardEvent[], target: Target, award: string): Map<number, number> {
  return oddsFrom(model, record(history, target), target, award);
}

/** Seeded random numbers (mulberry32), so the same event always gives the same chances. */
function random(seed: string) {
  let a = 0;
  for (const c of seed) a = (Math.imul(a, 31) + c.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** One normal draw from two uniforms (Box–Muller). */
const normal = (rnd: () => number) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());

/** Contenders: teams in chance order until 80% of the award is covered, at most 5, each at least 5%. */
function contenders(ps: { team: number; p: number }[]) {
  const out: typeof ps = [];
  let covered = 0;
  for (const x of [...ps].sort((a, b) => b.p - a.p || a.team - b.team)) {
    if (covered >= 0.8 || out.length === 5 || x.p < 0.05) break;
    out.push(x);
    covered += x.p;
  }
  return out;
}

/** fixed: award → team, for winners already announced (what-if marks or posted results). */
export function predict(model: AwardModel, history: AwardEvent[], target: Target, fixed: Record<string, number> = {}): Prediction {
  const r = record(history, target), list = awardsGiven(history, target.season), teams = [...new Set(target.teams)];
  const barred = barredFrom(r, target), sigma0 = model.sigma0 ?? 0;
  const Z = list.map((a) => teams.map((t) => score(model, r, t, a)));
  const eligible = list.map((a) => teams.map((t) => !(a === 'Inspire' && barred(t))));
  const sd = teams.map((t) => sigma0 / Math.sqrt(1 + (r.seen.get(t) ?? 0)));
  const fix = list.map((a) => (a in fixed ? teams.indexOf(fixed[a]) : -2)); // -2: not fixed; -1: fixed to a team not here
  const reserved = new Set(fix.filter((i) => i >= 0));
  const wins = list.map(() => teams.map(() => 0));
  const marks = Object.entries(fixed).filter(([a]) => list.includes(a)).sort();
  const rnd = random(`${target.season}/${target.code}${marks.length ? '/' + JSON.stringify(marks) : ''}`);
  let total = 0, total2 = 0;
  const tops = Z.map((z) => Math.max(...z));
  const runs = marks.length ? 3 * RUNS : RUNS; // marks make run weights uneven; more runs keep the numbers steady
  for (let run = 0; run < runs; run++) {
    const boost = sd.map((s) => (s ? Math.exp(s * normal(rnd)) : 1));
    const taken = teams.map(() => false), picks: number[] = [];
    let weight = 1;
    for (let k = 0; k < list.length && weight > 0; k++) {
      const q = teams.map((_, i) => (taken[i] || !eligible[k][i] ? 0 : Math.exp(Z[k][i] - tops[k]) * boost[i]));
      const all = q.reduce((a, b) => a + b, 0);
      if (fix[k] !== -2) { // forced: weight by how likely this pick was
        const f = fix[k];
        weight = f < 0 || !q[f] ? 0 : weight * (q[f] / all);
        if (weight) { taken[f] = true; picks[k] = f; }
        continue;
      }
      if (!all) { picks[k] = -1; continue; } // no one eligible: unawarded
      let free = all;
      for (const i of reserved) free -= q[i]; // teams marked for a later award can't take this one
      if (free <= all * 1e-12) { weight = 0; break; }
      weight *= free / all;
      let u = rnd() * free, pick = -1;
      for (let i = 0; i < q.length; i++) {
        if (!q[i] || reserved.has(i)) continue;
        pick = i; // the last one left also catches any rounding
        if ((u -= q[i]) < 0) break;
      }
      taken[pick] = true;
      picks[k] = pick;
    }
    if (!weight) continue;
    total += weight; total2 += weight * weight;
    picks.forEach((i, k) => { if (i >= 0) wins[k][i] += weight; });
  }
  const norm = total || 1;
  const chances: TeamChance[] = teams.map((team, i) => {
    const jsr = list.length ? Z.reduce((s, z) => s + z[i], 0) / list.length : 0;
    const by = Object.fromEntries(list.map((a, k) => [a, wins[k][i] / norm]));
    return {
      team, any: Object.values(by).reduce((a, b) => a + b, 0), by, jsr, sd: sd[i],
      lean: Object.fromEntries(list.map((a, k) => [a, Z[k][i] - jsr])), noInspire: barred(team),
      isNew: !r.seen.has(team), past: r.past.get(team) ?? [],
    };
  });
  return {
    teams: chances.sort((a, b) => b.any - a.any || a.team - b.team),
    fixed: Object.fromEntries(marks), ess: total2 ? (total * total) / total2 : 0, impossible: total === 0 && list.length > 0 && teams.length > 0 && marks.length > 0,
    awards: list.map((award) => {
      const b = model.backtest[award];
      return {
        award, close: !b || b.n < 30 || b.top3 < 1.5 * b.random3,
        top: contenders(chances.map((t) => ({ team: t.team, p: t.by[award] }))),
      };
    }),
  };
}
