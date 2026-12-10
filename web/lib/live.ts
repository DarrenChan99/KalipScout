import { cacheLife } from "next/cache";
import { loadEvent, type RawEvent as LegacyEvent } from "./fixtures/event";
import * as first from "./first";

export const SEASON = 2026;

// Server caches shared by every device, so a room of scouts doesn't each hit FIRST.
export async function event(season: number, code: string) {
  "use cache";
  cacheLife("minutes");
  return first.fetchEvent(season, code);
}

async function events(season: number) {
  "use cache: remote";
  cacheLife("hours");
  return first.fetchEvents(season);
}

export async function search(season: number, q: string) {
  return first.search(await events(season), q);
}

export async function region(season: number, r: string) {
  "use cache: remote";
  cacheLife("hours");
  return first.regionEvents(await events(season), season, r);
}

export async function stats(season: number) {
  return season < SEASON ? pastStats(season) : currentStats(season);
}

async function currentStats(season: number) {
  "use cache: remote";
  cacheLife("hours");
  return first.seasonStats(await events(season), season);
}

// Finished seasons don't change; they only feed projections (about 10s cold each).
async function pastStats(season: number) {
  "use cache: remote";
  cacheLife("days");
  return first.seasonStats(await events(season), season);
}

/** Live event for the Record page: FIRST schedule/scores, season OPR as the EPA stand-in. Null when FIRST has no such event. */
export async function getEvent(code: string, played?: number) {
  "use cache";
  cacheLife("minutes");
  const [ev, st] = await Promise.all([event(SEASON, code), stats(SEASON).catch((e) => (console.warn(String(e)), null))]);
  if (!ev) return null;
  const legacy: LegacyEvent = {
    name: ev.name, start: ev.start,
    location: { venue: ev.location?.venue ?? null, city: ev.location?.city ?? "", state: ev.location?.state ?? "" },
    teams: ev.teams.map((t) => {
      const q = st?.s[t.teamNumber];
      return { teamNumber: t.teamNumber, stats: null, team: { name: t.team?.name ?? "", quickStats: q ? { tot: { value: q[0] }, auto: { value: q[2] }, dc: { value: q[3] } } : null } };
    }),
    matches: ev.matches.filter((m) => m.tournamentLevel === "Quals").map((m) => ({
      matchNum: m.matchNum, tournamentLevel: "Quals", hasBeenPlayed: m.hasBeenPlayed,
      teams: m.teams.map((t) => ({ teamNumber: t.teamNumber, alliance: t.alliance, station: t.station })),
      scores: m.scores ? { red: { totalPoints: m.scores.red.total }, blue: { totalPoints: m.scores.blue.total } } : null,
    })),
  };
  return loadEvent(legacy, code, played);
}

/** "?played=N" replays an event as if cut after qual N. */
export const parsePlayed = (v: string | string[] | undefined) => {
  const n = Number(v);
  return typeof v === "string" && Number.isInteger(n) && n >= 0 ? n : undefined;
};
