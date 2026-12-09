import { cacheLife } from "next/cache";
import { loadNorcal } from "@/lib/norcal";

// NorCal FTC events with registered teams, read from norcalftc.org (it sends no CORS headers, so the
// browser can't read it directly). FTCScout only gets team lists days before an event; NorCal has them weeks early.
async function cached() {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 86400 });
  return JSON.stringify(await loadNorcal()); // throws on failure, which keeps failures out of the cache
}

export async function GET() {
  try {
    return new Response(await cached(), { headers: { "content-type": "application/json" } });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
