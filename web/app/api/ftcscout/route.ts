import { cacheLife } from "next/cache";

// Same-origin FTCScout GraphQL proxy for the scouting screens: one shared cache for every device,
// so a room of scouts doesn't each hit FTCScout (it runs out of DB connections at busy times).
async function forward(body: string) {
  "use cache";
  cacheLife("minutes");
  const r = await fetch("https://api.ftcscout.org/graphql", { method: "POST", headers: { "content-type": "application/json" }, body });
  const text = await r.text();
  // Throwing keeps failures out of the cache.
  if (!r.ok || text.includes('"errors"')) throw Object.assign(new Error(text), { status: r.status });
  return text;
}

export async function POST(req: Request) {
  const body = await req.text();
  if (body.length > 20_000) return new Response("query too large", { status: 413 });
  try {
    return new Response(await forward(body), { headers: { "content-type": "application/json" } });
  } catch (e) {
    const err = e as Error & { status?: number };
    // Pass FTCScout's own error through so the client's messages ("busy", etc.) still work.
    return new Response(err.message, { status: err.status && err.status !== 200 ? err.status : 200, headers: { "content-type": "application/json" } });
  }
}
