// Official FIRST FTC Events API (ftc-api.firstinspires.org). Source of truth for schedule, scores and
// team list; FTCScout mirrors it on a delay and adds OPR / season stats, which FIRST doesn't have.
import type { RawEvent } from "./fixtures/event.ts";

type FirstMatch = {
  matchNumber: number; postResultTime: string | null; scoreRedFinal: number | null; scoreBlueFinal: number | null;
  teams: { teamNumber: number; station: string; teamName?: string }[];
};

/** Event from FIRST shaped like FTCScout's (stats null). Null when creds are unset or FIRST has no such event. */
export async function fetchFirst(code: string, season: number): Promise<RawEvent | null> {
  const user = process.env.FTC_API_USER, key = process.env.FTC_API_KEY;
  if (!user || !key) return null;
  const get = async (path: string) => {
    const res = await fetch(`https://ftc-api.firstinspires.org/v2.0/${season}/${path}`, {
      headers: { authorization: `Basic ${btoa(`${user}:${key}`)}` },
    });
    if (!res.ok) throw new Error(`FIRST API ${res.status} on ${path}`);
    return res.json();
  };
  const c = encodeURIComponent(code);
  // ponytail: one teams page (FIRST pages at 65+); fine for NorCal-sized events.
  const [ev, tm, sc] = await Promise.all([get(`events?eventCode=${c}`), get(`teams?eventCode=${c}`), get(`schedule/${c}/qual/hybrid`)]);
  const e = ev.events?.[0];
  if (!e) return null;
  return {
    name: e.name, start: String(e.dateStart).slice(0, 10),
    location: { venue: e.venue ?? null, city: e.city, state: e.stateprov },
    teams: (tm.teams as { teamNumber: number; nameShort: string }[]).map((t) => ({
      teamNumber: t.teamNumber, team: { name: t.nameShort }, stats: null,
    })),
    matches: (sc.schedule as FirstMatch[]).map((m) => {
      const done = m.postResultTime != null && m.scoreRedFinal != null && m.scoreBlueFinal != null;
      return {
        matchNum: m.matchNumber, tournamentLevel: "Quals", hasBeenPlayed: done,
        teams: m.teams.map((t) => ({ teamNumber: t.teamNumber, alliance: t.station.slice(0, -1), station: t.station.slice(-1) })),
        scores: done ? { red: { totalPoints: m.scoreRedFinal! }, blue: { totalPoints: m.scoreBlueFinal! } } : null,
      };
    }),
  };
}

/** FIRST's schedule/scores/teams when it has them, with FTCScout's stats per team; otherwise whichever exists. */
export function mergeEvents(scout: RawEvent | null, first: RawEvent | null): RawEvent | null {
  if (!first || !first.teams.length) return scout ?? first;
  const byNum = new Map(scout?.teams.map((t) => [t.teamNumber, t]));
  return {
    ...first,
    teams: first.teams.map((t) => {
      const s = byNum.get(t.teamNumber);
      return { ...t, stats: s?.stats ?? null, team: { name: t.team.name, quickStats: s?.team.quickStats } };
    }),
    matches: first.matches.length ? first.matches : scout?.matches ?? [],
  };
}
