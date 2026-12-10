// Award predictor (specs/008-award-predictor): how likely each team at an event is to win each judged award, from
// past awards. A team's rating per award is a weighted sum of its record; its odds are its share of e^rating among the
// teams there; then the event is simulated so no team wins two. Weights come from scripts/awards_fit.py, whose features
// must match `features` here (tests/awards.test.ts checks). Pure: no network, no React.

/** season, code, start date, type, team numbers, and judged awards as [type, placement, team]. */
export type AwardEvent = { season: number; code: string; start: string; type: string; teams: number[]; awards: [string, number, number][] };
export type AwardModel = {
  fitted: string; weights: { shared: number[]; dev: Record<string, number[]> };
  backtest: Record<string, { n: number; top3: number; random3: number }>; events: AwardEvent[];
};
export type Target = Pick<AwardEvent, 'season' | 'code' | 'start' | 'type' | 'teams'>;
export type PastAward = { season: number; code: string; award: string; placement: number };
/** any: chance of any judged award. by: chance of each. isNew: never at a NorCal event before. */
export type TeamChance = { team: number; any: number; by: Record<string, number>; isNew: boolean; past: PastAward[] };
/** close: history can't tell teams apart for this award, so don't show its numbers. */
export type Prediction = { awards: { award: string; close: boolean; top: { team: number; p: number }[] }[]; teams: TeamChance[] };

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

function oddsFrom(model: AwardModel, r: Rec, target: Target, award: string): Map<number, number> {
  const w = model.weights.shared.map((x, i) => x + (model.weights.dev[award]?.[i] ?? 0));
  const teams = [...new Set(target.teams)];
  const barred = (t: number) => award === 'Inspire' && target.type !== 'Championship' && r.inspired.has(t);
  const raw = teams.map((t) => (barred(t) ? 0 : Math.exp(features(r, t, award).reduce((s, x, i) => s + x * w[i], 0))));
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

export function predict(model: AwardModel, history: AwardEvent[], target: Target): Prediction {
  const r = record(history, target), list = awardsGiven(history, target.season), teams = [...new Set(target.teams)];
  const odds = list.map((a) => [...oddsFrom(model, r, target, a).values()]);
  const wins = list.map(() => teams.map(() => 0));
  const rnd = random(`${target.season}/${target.code}`);
  for (let run = 0; run < RUNS; run++) {
    const taken = teams.map(() => false);
    odds.forEach((p, k) => {
      const left = p.reduce((s, x, i) => (taken[i] ? s : s + x), 0);
      if (!left) return;
      let u = rnd() * left, pick = -1;
      for (let i = 0; i < p.length; i++) {
        if (taken[i] || !p[i]) continue;
        pick = i; // the last one left also catches any rounding
        if ((u -= p[i]) < 0) break;
      }
      taken[pick] = true;
      wins[k][pick]++;
    });
  }
  const chances: TeamChance[] = teams.map((team, i) => ({
    team, any: wins.reduce((s, w) => s + w[i], 0) / RUNS, by: Object.fromEntries(list.map((a, k) => [a, wins[k][i] / RUNS])),
    isNew: !r.seen.has(team), past: r.past.get(team) ?? [],
  }));
  return {
    teams: chances.sort((a, b) => b.any - a.any || a.team - b.team),
    awards: list.map((award) => {
      const b = model.backtest[award];
      return {
        award, close: !b || b.n < 30 || b.top3 < 1.5 * b.random3,
        top: chances.map((t) => ({ team: t.team, p: t.by[award] })).sort((x, y) => y.p - x.p || x.team - y.team).slice(0, 3),
      };
    }),
  };
}
