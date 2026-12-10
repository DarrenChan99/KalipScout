// Match predictions for the team history page (separate file: model.ts → api.ts → ftcscout.ts would loop).
import { fragFor, gql } from './ftcscout';
import { computeModel } from './model';
import type { RawAlliance, RawEvent, RawMatch } from './api';

// ── Match predictions for the team history page ───────────────────────────────────────────────────────────
// Runs the event pages' own EPA model (lib/model.ts) over the whole event from FTCScout's data. Each match is
// predicted from the matches before it only, so these are the calls the model would have made at the time.
// Each team starts at its best OPR from its events that season that ended before this one started (the event
// pages' prior, without later results leaking in); teams with no earlier event start at half the event average.
export type MatchPred = { us: number; them: number; pWin: number; noShow: boolean };
export type EventPred = {
  byMatch: Map<string, MatchPred>; // HistMatch.key (FTCScout match id)
  epa: number | null; epaRank: number | null; teams: number;
  expWins: number; wins: number; graded: number; // expected vs actual wins in played matches
  accuracy: number | null; played: number; // share of all event matches the model called right
};

const memo = new Map<string, Promise<EventPred | null>>();
/** Cached for the page's life; a failed fetch is forgotten so it can be retried. */
export function eventPredictionsCached(season: number, code: string, n: number) {
  const k = `${season}/${code}/${n}`;
  let p = memo.get(k);
  if (!p) { p = eventPredictions(season, code, n).catch(() => { memo.delete(k); return null; }); memo.set(k, p); }
  return p;
}

export async function eventPredictions(season: number, code: string, n: number): Promise<EventPred | null> {
  const f = fragFor(season);
  type Al = { totalPoints: number; totalPointsNp: number; autoPoints: number } | null;
  type Ev = { event: { start: string; end: string; code: string }; stats: { opr?: { totalPointsNp: number; autoPoints: number } } | null };
  const d = await gql<{ e: {
    start: string;
    teams: { teamNumber: number; team: { name: string; events: Ev[] } | null }[];
    matches: { id: number; tournamentLevel: RawMatch['tournamentLevel']; series: number; matchNum: number; hasBeenPlayed: boolean;
      scheduledStartTime: string | null; actualStartTime: string | null;
      teams: { teamNumber: number; alliance: string; station: string; noShow: boolean; dq: boolean }[];
      scores: { red?: Al; blue?: Al } | null }[];
  } | null }>(
    `query($s:Int!,$c:String!){ e: eventByCode(season:$s, code:$c){ start teams{ teamNumber team{ name
        events(season:$s){ event{ start end code } stats{ ... on TeamEventStats${f} { opr{ totalPointsNp autoPoints } } } } } }
      matches{ id tournamentLevel series matchNum hasBeenPlayed scheduledStartTime actualStartTime
        teams{ teamNumber alliance station noShow dq }
        scores{ ... on MatchScores${f} { red{ totalPoints totalPointsNp autoPoints } blue{ totalPoints totalPointsNp autoPoints } } } } } }`,
    { s: season, c: code }, 20000);
  if (!d.e) return null;
  const al = (a: Al | undefined): RawAlliance | null => (a ? { total: a.totalPoints, np: a.totalPointsNp, auto: a.autoPoints ?? 0, eg: 0 } : null);
  const matches: RawMatch[] = d.e.matches
    .filter((m) => m.teams.some((t) => t.alliance === 'Red') && m.teams.some((t) => t.alliance === 'Blue')) // in-person only
    .map((m) => {
      const r = al(m.scores?.red), b = al(m.scores?.blue);
      return {
        id: m.id, matchNum: m.matchNum, series: m.series, tournamentLevel: m.tournamentLevel, description: '',
        hasBeenPlayed: m.hasBeenPlayed, scheduledStartTime: m.scheduledStartTime, actualStartTime: m.actualStartTime,
        teams: m.teams.map((t) => ({ teamNumber: t.teamNumber, alliance: t.alliance as RawMatch['teams'][0]['alliance'], station: t.station, noShow: t.noShow, dq: t.dq })),
        scores: r && b ? { red: r, blue: b } : null,
      };
    });
  if (!matches.length) return null;
  const ev: RawEvent = {
    season, code, name: code, start: '', end: '', type: '',
    teams: d.e.teams.map((t) => ({ teamNumber: t.teamNumber, team: t.team ? { name: t.team.name } : null, stats: null } as unknown as RawEvent['teams'][0])),
    matches,
  };
  const prior = new Map<number, { tot: number; auto: number; tele: number; eg: number }>();
  for (const t of d.e.teams) {
    let best: { totalPointsNp: number; autoPoints: number } | null = null;
    for (const x of t.team?.events ?? [])
      if (x.event.code !== code && x.event.end < d.e.start && x.stats?.opr && (!best || x.stats.opr.totalPointsNp > best.totalPointsNp)) best = x.stats.opr;
    if (best) prior.set(t.teamNumber, { tot: best.totalPointsNp, auto: best.autoPoints, tele: best.totalPointsNp - best.autoPoints, eg: 0 });
  }
  const model = computeModel(ev, prior.size ? prior : undefined);
  const byMatch = new Map<string, MatchPred>();
  let expWins = 0, wins = 0, graded = 0, right = 0, calls = 0;
  for (const r of model.matches) {
    const red = r.red.includes(n), blue = r.blue.includes(n);
    if (r.played && r.scoreRed != null && r.scoreBlue != null && r.scoreRed !== r.scoreBlue && r.predRed !== r.predBlue) {
      calls++;
      if ((r.predRed > r.predBlue) === (r.scoreRed > r.scoreBlue)) right++;
    }
    if (!red && !blue) continue;
    const us = red ? r.predRed : r.predBlue, them = red ? r.predBlue : r.predRed, pWin = red ? r.pRed : 1 - r.pRed;
    const noShow = r.played && !!r.raw.teams.find((x) => x.teamNumber === n)?.noShow; // played without them: predicted without them
    byMatch.set(String(r.raw.id), { us, them, pWin, noShow });
    if (r.played && r.scoreRed != null && r.scoreBlue != null) {
      graded++; expWins += pWin;
      const mine = red ? r.scoreRed : r.scoreBlue, theirs = red ? r.scoreBlue : r.scoreRed;
      wins += mine > theirs ? 1 : mine === theirs ? 0.5 : 0;
    }
  }
  const sorted = [...model.teams.values()].sort((a, b) => b.epa.tot - a.epa.tot);
  const me = sorted.findIndex((t) => t.num === n);
  return {
    byMatch, epa: me >= 0 ? sorted[me].epa.tot : null, epaRank: me >= 0 ? me + 1 : null, teams: sorted.length,
    expWins, wins, graded, accuracy: calls ? right / calls : null, played: calls,
  };
}
