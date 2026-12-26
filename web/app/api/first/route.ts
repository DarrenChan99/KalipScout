import { event, region, search, SEASON, stats } from "@/lib/live";
import { missingKeys } from "@/lib/first";

// FIRST FTC Events API for the scouting screens, cached server-side (lib/live.ts).
// GET ?kind=event&season=&code= | search&q= | region&region= | stats
export const maxDuration = 300; // a cold season-stats build walks every event's schedule

const json = (d: unknown, status = 200) => Response.json(d, { status });

export async function GET(req: Request) {
  const missing = missingKeys();
  if (missing) return json({ error: missing }, 503);
  const p = new URL(req.url).searchParams;
  const season = Number(p.get("season") ?? SEASON);
  if (!Number.isInteger(season) || season < 2019 || season > 2100) return json({ error: "bad season" }, 400);
  const code = (p.get("code") ?? "").toUpperCase(), reg = (p.get("region") ?? "").toUpperCase(), q = (p.get("q") ?? "").trim();
  try {
    switch (p.get("kind")) {
      case "event":
        if (!/^[A-Z0-9]{2,20}$/.test(code)) return json({ error: "bad code" }, 400);
        return json(await event(season, code));
      case "search":
        if (!q || q.length > 80) return json({ error: "bad query" }, 400);
        return json(await search(season, q));
      case "region": {
        if (!/^[A-Z0-9]{2,8}$/.test(reg)) return json({ error: "bad region" }, 400);
        const [events, st] = await Promise.all([region(season, reg), stats(season)]);
        return json({ active: st.active, events });
      }
      case "stats": {
        return json(await stats(season)); // { active, s: team → [opr, rank, auto, teleop+endgame] }
      }
      default:
        return json({ error: "bad kind" }, 400);
    }
  } catch (e) {
    console.error("FIRST API:", e);
    return json({ error: "FIRST's API didn't answer. Try again in a minute." }, 502);
  }
}
