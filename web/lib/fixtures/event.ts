// Mockup fixture: real FTCScout snapshot of USCANOBEQ (NorCal Berkeley QT, 2026-12-06), cut so the first
// `played` quals count as played and the rest are upcoming.
// ponytail: EPA stand-in = FTCScout full-event OPR (it leaks future matches into "predicted");
// swap for Neon epa_team after the statcube port.
import raw from "./USCANOBEQ.raw.json" with { type: "json" };
import { redWinProb, scoreSigma, SEASON_PARAMS as P } from "../epa/winProbability.ts";

export type Tier = "Elite" | "Strong" | "Average" | "Developing";
export type EventTeam = {
  n: number; name: string; epa: number; auto: number; teleop: number; tier: Tier; pct: number;
  w: number; l: number; rankNow: number | null; predRank: number; pTop4: number; scores: number[];
};
export type EventMatch = {
  n: number; red: number[]; blue: number[]; pRed: number; predRed: number; predBlue: number;
  sdRed: number; sdBlue: number; played: boolean; redScore?: number; blueScore?: number; correct?: boolean;
};
export type EventData = {
  code: string; name: string; date: string; venue: string; played: number;
  teams: EventTeam[]; matches: EventMatch[]; accuracy: number | null;
};

const ev = raw.data.eventByCode;
const SIMS = 4000;

function rng(seed: number) { // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

// ponytail: rank = wins, then total alliance points. 2026 RP rules (statcube rankings.js) come with the port.
function rankOf(nums: number[], wins: Map<number, number>, pts: Map<number, number>) {
  const order = [...nums].sort((a, b) => (wins.get(b)! - wins.get(a)!) || (pts.get(b)! - pts.get(a)!));
  return new Map(order.map((n, i) => [n, i + 1]));
}

function tierOf(pct: number): Tier {
  return pct >= 95 ? "Elite" : pct >= 75 ? "Strong" : pct >= 40 ? "Average" : "Developing";
}

export function loadEvent(played = 10): EventData {
  const epa = new Map(ev.teams.map((t) => [t.teamNumber, t.stats!.opr]));
  const E = (n: number) => epa.get(n)!.totalPointsNp;
  const quals = ev.matches.filter((m) => m.tournamentLevel === "Quals").sort((a, b) => a.matchNum - b.matchNum);
  const side = (m: (typeof quals)[number], a: string) =>
    m.teams.filter((t) => t.alliance === a).sort((x, y) => x.station.localeCompare(y.station)).map((t) => t.teamNumber);

  const matches: EventMatch[] = quals.map((m) => {
    const red = side(m, "Red"), blue = side(m, "Blue");
    const predRed = red.reduce((s, n) => s + E(n), 0), predBlue = blue.reduce((s, n) => s + E(n), 0);
    const pRed = redWinProb(red.map(E), blue.map(E), P);
    const isPlayed = m.matchNum <= played;
    const s = m.scores as { red: { totalPoints: number }; blue: { totalPoints: number } };
    return {
      n: m.matchNum, red, blue, pRed, predRed, predBlue,
      sdRed: scoreSigma(predRed, P), sdBlue: scoreSigma(predBlue, P), played: isPlayed,
      ...(isPlayed && {
        redScore: s.red.totalPoints, blueScore: s.blue.totalPoints,
        correct: (pRed >= 0.5) === (s.red.totalPoints > s.blue.totalPoints),
      }),
    };
  });

  const nums = ev.teams.map((t) => t.teamNumber);
  const wins = new Map(nums.map((n) => [n, 0])), pts = new Map(nums.map((n) => [n, 0]));
  const scores = new Map<number, number[]>(nums.map((n) => [n, []]));
  for (const m of matches.filter((m) => m.played)) {
    const redWon = m.redScore! > m.blueScore!;
    for (const n of m.red) { wins.set(n, wins.get(n)! + +redWon); pts.set(n, pts.get(n)! + m.redScore!); scores.get(n)!.push(m.redScore!); }
    for (const n of m.blue) { wins.set(n, wins.get(n)! + +!redWon); pts.set(n, pts.get(n)! + m.blueScore!); scores.get(n)!.push(m.blueScore!); }
  }
  const nowRank = rankOf(nums, wins, pts);

  // Monte Carlo of the remaining quals (statcube simulate.js idea, simplified).
  const r = rng(23346), top4 = new Map(nums.map((n) => [n, 0])), rankSum = new Map(nums.map((n) => [n, 0]));
  for (let i = 0; i < SIMS; i++) {
    const w = new Map(wins), p = new Map(pts);
    for (const m of matches.filter((m) => !m.played)) {
      const rs = m.predRed + m.sdRed * gauss(r), bs = m.predBlue + m.sdBlue * gauss(r);
      for (const n of m.red) { w.set(n, w.get(n)! + +(rs > bs)); p.set(n, p.get(n)! + rs); }
      for (const n of m.blue) { w.set(n, w.get(n)! + +(bs >= rs)); p.set(n, p.get(n)! + bs); }
    }
    for (const [n, k] of rankOf(nums, w, p)) { rankSum.set(n, rankSum.get(n)! + k); if (k <= 4) top4.set(n, top4.get(n)! + 1); }
  }

  const sorted = [...ev.teams].sort((a, b) => E(b.teamNumber) - E(a.teamNumber));
  const teams: EventTeam[] = sorted.map((t, i) => {
    const pct = Math.round(100 * (1 - i / sorted.length));
    const anyPlayed = matches.some((m) => m.played && [...m.red, ...m.blue].includes(t.teamNumber));
    return {
      n: t.teamNumber, name: t.team.name, epa: E(t.teamNumber), auto: t.stats!.opr.autoPoints, teleop: t.stats!.opr.dcPoints,
      pct, tier: tierOf(pct), w: wins.get(t.teamNumber)!, l: scores.get(t.teamNumber)!.length - wins.get(t.teamNumber)!,
      rankNow: anyPlayed ? nowRank.get(t.teamNumber)! : null,
      predRank: rankSum.get(t.teamNumber)! / SIMS, pTop4: top4.get(t.teamNumber)! / SIMS, scores: scores.get(t.teamNumber)!,
    };
  });

  const done = matches.filter((m) => m.played);
  return {
    code: "USCANOBEQ", name: ev.name, date: ev.start, venue: `${ev.location.venue} · ${ev.location.city}, ${ev.location.state}`,
    played, teams, matches, accuracy: done.length ? done.filter((m) => m.correct).length / done.length : null,
  };
}

export const teamName = (n: number) => ev.teams.find((t) => t.teamNumber === n)?.team.name ?? String(n);
