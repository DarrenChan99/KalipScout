import { cacheLife } from "next/cache";
import { SEASON } from "@/lib/live";
import { loadSeasonBoard } from "@/scout/lib/seasonEpa";

export const maxDuration = 120; // a cold season is 10 to 30 s of FTCScout queries

// One shared copy for everyone. Finished seasons don't change; this one is worked out again hourly.
async function board(season: number) {
  "use cache: remote";
  if (season < SEASON) cacheLife("max");
  else cacheLife({ stale: 300, revalidate: 3600, expire: 7 * 86400 });
  return JSON.stringify(await loadSeasonBoard(season)); // throws on failure, which keeps failures out of the cache
}

/** GET ?season=2026 → SeasonBoard: every team's season EPA, OPR, scores and record. */
export async function GET(req: Request) {
  const season = Number(new URL(req.url).searchParams.get("season") ?? SEASON);
  if (!Number.isInteger(season) || season < 2019 || season > SEASON) return Response.json({ error: "unknown season" }, { status: 400 });
  try {
    return new Response(await board(season), { headers: { "content-type": "application/json" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
