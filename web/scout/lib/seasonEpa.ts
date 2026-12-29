// Season EPA for every team in the world, for the Leaderboard tab. Runs the event pages' EPA model (model.ts) over
// every official event of a season in date order, each team carrying its EPA from one event into the next.
// Server-side only in practice (app/api/leaderboard): a season is 750 to 1,500 events, 10 to 25 MB of matches.
import type { RawAlliance, RawEvent } from './api.ts';
import { computeModel, type Comp } from './model.ts';
import { fragFor, gql } from './ftcscout.ts';

/** One team's season. Points never include penalties. */
export type SeasonRow = {
  num: number; name: string; where: string;
  region: string;       // home region: where it played most of its events
  epa: number; auto: number; tele: number; // tele includes endgame
  opr: number | null;   // at its best event
  best: string;         // code of that event
  avg: number; high: number; // its alliances' scores
  w: number; l: number; t: number; // qualification matches
};
export type SeasonBoard = { season: number; at: number; rows: SeasonRow[] };

type Loc = { city: string | null; state: string | null; country: string | null } | null;
type Side = { totalPoints: number; totalPointsNp: number; autoPoints: number };
export type SeasonEvent = {
  code: string; regionCode: string | null; start: string;
  teams: { teamNumber: number; team: { name: string; location: Loc } | null }[];
  matches: {
    id: number; tournamentLevel: string; series: number; matchNum: number; hasBeenPlayed: boolean;
    scores: { red?: Side; blue?: Side } | null;
    teams: { teamNumber: number; alliance: string; noShow: boolean }[];
  }[];
};

const side = (s: Side) => ({ total: s.totalPoints, np: s.totalPointsNp, auto: s.autoPoints, eg: 0 }) as RawAlliance;
const place = (l: Loc | undefined) => [l?.city, l?.country === 'USA' ? l?.state : l?.country].filter(Boolean).join(', ');

/** Pure: a season's events → one row per team that played, best EPA first. */
export function buildBoard(season: number, evs: SeasonEvent[]): SeasonBoard {
  const epa = new Map<number, Comp>();
  const acc = new Map<number, Omit<SeasonRow, 'epa' | 'auto' | 'tele' | 'region' | 'avg'> & { sum: number; n: number; regions: Map<string, number> }>();
  for (const e of [...evs].sort((a, b) => a.start.localeCompare(b.start) || a.code.localeCompare(b.code))) {
    const matches = e.matches.filter((m) => m.hasBeenPlayed && m.scores?.red && m.scores.blue)
      .map((m) => ({ ...m, scores: { red: side(m.scores!.red!), blue: side(m.scores!.blue!) } }));
    if (!matches.length) continue;
    const info = new Map(e.teams.map((t) => [t.teamNumber, t.team]));
    const model = computeModel({ teams: [], matches } as unknown as RawEvent, epa);
    const played = new Map<number, number[]>();
    for (const m of matches) for (const t of m.teams) if (!t.noShow) {
      const v = m.scores[t.alliance === 'Red' ? 'red' : 'blue'].np;
      played.get(t.teamNumber)?.push(v) ?? played.set(t.teamNumber, [v]);
    }
    for (const r of model.teams.values()) {
      const pts = played.get(r.num);
      if (!pts) continue;
      epa.set(r.num, r.epa);
      let a = acc.get(r.num);
      if (!a) acc.set(r.num, a = { num: r.num, name: '', where: '', opr: null, best: e.code, high: 0, w: 0, l: 0, t: 0, sum: 0, n: 0, regions: new Map() });
      const t = info.get(r.num);
      if (t) { a.name = t.name; a.where = place(t.location); }
      if (r.opr != null && (a.opr == null || r.opr > a.opr)) { a.opr = r.opr; a.best = e.code; }
      a.w += r.w; a.l += r.l; a.t += r.t; a.n += pts.length;
      for (const p of pts) { a.sum += p; if (p > a.high) a.high = p; }
      if (e.regionCode) a.regions.set(e.regionCode, (a.regions.get(e.regionCode) ?? 0) + 1);
    }
  }
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const rows = [...acc.values()].map(({ sum, n, regions, ...a }): SeasonRow => {
    const e = epa.get(a.num)!;
    // Most events wins; a tie goes to the region it played in first (Map keeps insertion order, sort is stable).
    const region = [...regions].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '';
    return { ...a, region, epa: r1(e.tot), auto: r1(e.auto), tele: r1(e.tot - e.auto), opr: a.opr == null ? null : r1(a.opr), avg: r1(sum / n) };
  }).sort((a, b) => b.epa - a.epa || a.num - b.num);
  return { season, at: Date.now(), rows };
}

// Same event types as the event list (lib/first.ts): no scrimmages or off-season events.
const OFFICIAL = new Set(['NonAdvancement', 'LeagueMeet', 'Qualifier', 'LeagueTournament', 'Championship', 'FIRSTChampionship', 'SuperQualifier', 'Premier']);
const BATCH = 50;

export async function loadSeasonBoard(season: number): Promise<SeasonBoard> {
  const list = (await retry(() => gql<{ e: { code: string; type: string }[] }>(
    'query($s:Int!){ e: eventsSearch(season:$s, region:All, hasMatches:true){ code type } }', { s: season }))).e.filter((e) => OFFICIAL.has(e.type));
  const batches = Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => list.slice(i * BATCH, (i + 1) * BATCH));
  const evs: SeasonEvent[] = [];
  const S = '{ totalPoints totalPointsNp autoPoints }';
  // Three at a time: FTCScout turns away bursts. Any batch that keeps failing fails the whole board, so a partial one is never cached.
  await Promise.all([0, 1, 2].map(async () => {
    for (let b = batches.shift(); b; b = batches.shift()) {
      const q = `{ ${b.map((e, i) => `e${i}: eventByCode(season:${season}, code:${JSON.stringify(e.code)}){ ...E }`).join(' ')} }
        fragment E on Event { code regionCode start teams{ teamNumber team{ name location{ city state country } } }
          matches{ id tournamentLevel series matchNum hasBeenPlayed teams{ teamNumber alliance noShow }
            scores{ ... on MatchScores${fragFor(season)} { red ${S} blue ${S} } } } }`;
      evs.push(...Object.values(await retry(() => gql<Record<string, SeasonEvent | null>>(q, {}, 45000))).filter((e) => !!e));
    }
  }));
  return buildBoard(season, evs);
}

async function retry<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f(); } catch (e) { if (i >= 3) throw e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
}
