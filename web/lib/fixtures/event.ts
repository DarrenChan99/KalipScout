// Event model built from an FTCScout-shaped event (live via lib/live.ts from FIRST; tests use the
// frozen USCANOBEQ.raw.json snapshot of NorCal Berkeley QT, 2026-12-06).
// ponytail: EPA stand-in = event OPR, else season quickStats (live: best season OPR from FIRST); OPR covers the whole event so a
// `played` replay cut leaks later matches into "predicted", and after a team's first match event OPR is noisy.
// Swap for Neon epa_team after the statcube port.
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

type Pts = { totalPointsNp: number; autoPoints: number; dcPoints: number };
type Val = { value: number };
export type RawEvent = {
  name: string; start: string; location: { venue: string | null; city: string; state: string };
  teams: {
    teamNumber: number;
    team: { name: string; quickStats?: { tot: Val; auto: Val; dc: Val } | null };
    stats: { opr: Pts } | null;
  }[];
  matches: {
    matchNum: number; tournamentLevel: string; hasBeenPlayed?: boolean; // absent in the old snapshot
    teams: { teamNumber: number; alliance: string; station: string }[];
    scores: { red: { totalPoints: number }; blue: { totalPoints: number } } | null;
  }[];
};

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

/** `played` (optional) replays the event cut after that qual; by default a match is played once it has scores. */
export function loadEvent(ev: RawEvent, code: string, played = Infinity): EventData {
  // ponytail: a team with no event OPR and no season stats counts as 0 EPA.
  const epa = new Map(ev.teams.map((t) => {
    const q = t.team.quickStats;
    return [t.teamNumber, t.stats?.opr ?? (q ? { totalPointsNp: q.tot.value, autoPoints: q.auto.value, dcPoints: q.dc.value } : { totalPointsNp: 0, autoPoints: 0, dcPoints: 0 })];
  }));
  const E = (n: number) => epa.get(n)?.totalPointsNp ?? 0;
  const quals = ev.matches.filter((m) => m.tournamentLevel === "Quals").sort((a, b) => a.matchNum - b.matchNum);
  const side = (m: (typeof quals)[number], a: string) =>
    m.teams.filter((t) => t.alliance === a).sort((x, y) => x.station.localeCompare(y.station)).map((t) => t.teamNumber);

  const matches: EventMatch[] = quals.map((m) => {
    const red = side(m, "Red"), blue = side(m, "Blue");
    const predRed = red.reduce((s, n) => s + E(n), 0), predBlue = blue.reduce((s, n) => s + E(n), 0);
    const pRed = redWinProb(red.map(E), blue.map(E), P);
    const s = m.scores;
    const isPlayed = !!s && m.hasBeenPlayed !== false && m.matchNum <= played;
    return {
      n: m.matchNum, red, blue, pRed, predRed, predBlue,
      sdRed: scoreSigma(predRed, P), sdBlue: scoreSigma(predBlue, P), played: isPlayed,
      ...(isPlayed && {
        redScore: s!.red.totalPoints, blueScore: s!.blue.totalPoints,
        correct: (pRed >= 0.5) === (s!.red.totalPoints > s!.blue.totalPoints),
      }),
    };
  });

  const nums = ev.teams.map((t) => t.teamNumber);
  const wins = new Map(nums.map((n) => [n, 0])), pts = new Map(nums.map((n) => [n, 0]));
  const scores = new Map<number, number[]>(nums.map((n) => [n, []]));
  for (const m of matches.filter((m) => m.played)) {
    const redWon = m.redScore! > m.blueScore!;
    for (const n of m.red.filter((n) => wins.has(n))) { wins.set(n, wins.get(n)! + +redWon); pts.set(n, pts.get(n)! + m.redScore!); scores.get(n)!.push(m.redScore!); }
    for (const n of m.blue.filter((n) => wins.has(n))) { wins.set(n, wins.get(n)! + +!redWon); pts.set(n, pts.get(n)! + m.blueScore!); scores.get(n)!.push(m.blueScore!); }
  }
  const nowRank = rankOf(nums, wins, pts);

  // Monte Carlo of the remaining quals (statcube simulate.js idea, simplified).
  const r = rng(23346), top4 = new Map(nums.map((n) => [n, 0])), rankSum = new Map(nums.map((n) => [n, 0]));
  for (let i = 0; i < SIMS; i++) {
    const w = new Map(wins), p = new Map(pts);
    for (const m of matches.filter((m) => !m.played)) {
      const rs = m.predRed + m.sdRed * gauss(r), bs = m.predBlue + m.sdBlue * gauss(r);
      for (const n of m.red.filter((n) => w.has(n))) { w.set(n, w.get(n)! + +(rs > bs)); p.set(n, p.get(n)! + rs); }
      for (const n of m.blue.filter((n) => w.has(n))) { w.set(n, w.get(n)! + +(bs >= rs)); p.set(n, p.get(n)! + bs); }
    }
    for (const [n, k] of rankOf(nums, w, p)) { rankSum.set(n, rankSum.get(n)! + k); if (k <= 4) top4.set(n, top4.get(n)! + 1); }
  }

  const sorted = [...ev.teams].sort((a, b) => E(b.teamNumber) - E(a.teamNumber));
  const teams: EventTeam[] = sorted.map((t, i) => {
    const pct = Math.round(100 * (1 - i / sorted.length));
    const anyPlayed = matches.some((m) => m.played && [...m.red, ...m.blue].includes(t.teamNumber));
    return {
      n: t.teamNumber, name: t.team.name, epa: E(t.teamNumber), auto: epa.get(t.teamNumber)!.autoPoints, teleop: epa.get(t.teamNumber)!.dcPoints,
      pct, tier: tierOf(pct), w: wins.get(t.teamNumber)!, l: scores.get(t.teamNumber)!.length - wins.get(t.teamNumber)!,
      rankNow: anyPlayed ? nowRank.get(t.teamNumber)! : null,
      predRank: rankSum.get(t.teamNumber)! / SIMS, pTop4: top4.get(t.teamNumber)! / SIMS, scores: scores.get(t.teamNumber)!,
    };
  });

  const done = matches.filter((m) => m.played);
  return {
    code, name: ev.name, date: ev.start,
    venue: [ev.location.venue, `${ev.location.city}, ${ev.location.state}`].filter(Boolean).join(" · "),
    played: done.length, teams, matches, accuracy: done.length ? done.filter((m) => m.correct).length / done.length : null,
  };
}

