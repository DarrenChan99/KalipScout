import { cacheLife } from "next/cache";
import { loadEvent, type RawEvent } from "./fixtures/event";

export const SEASON = 2026;
export const ftcscoutTeam = (n: number) => `https://ftcscout.org/teams/${n}`;
export const ftcscoutEvent = (code: string) => `https://ftcscout.org/events/${SEASON}/${code}`;

const QUERY = `query($season: Int!, $code: String!) { eventByCode(season:$season,code:$code){name start end location{venue city state} teams{teamNumber team{name quickStats(season:$season){tot{value} auto{value} dc{value}}} stats{__typename ... on TeamEventStats2026{rank rp wins losses ties opr{totalPointsNp autoPoints dcPoints}}}} matches{matchNum hasBeenPlayed tournamentLevel series teams{teamNumber alliance station} scores{__typename ... on MatchScores2026{red{totalPoints totalPointsNp autoPoints dcPoints} blue{totalPoints totalPointsNp autoPoints dcPoints}}}}} }`;

/** Live event from FTCScout, modelled. Null when FTCScout has no such event. Cached a few minutes. */
export async function getEvent(code: string, played?: number) {
  "use cache";
  cacheLife("minutes");
  const res = await fetch("https://api.ftcscout.org/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: QUERY, variables: { season: SEASON, code } }),
  });
  if (!res.ok) throw new Error(`FTCScout ${res.status}`);
  const body = (await res.json()) as { data?: { eventByCode: RawEvent | null }; errors?: { message: string }[] };
  if (body.errors?.length) throw new Error(`FTCScout: ${body.errors[0].message}`);
  const ev = body.data?.eventByCode;
  return ev ? loadEvent(ev, code, played) : null;
}

/** "?played=N" replays an event as if cut after qual N. */
export const parsePlayed = (v: string | string[] | undefined) => {
  const n = Number(v);
  return typeof v === "string" && Number.isInteger(n) && n >= 0 ? n : undefined;
};
