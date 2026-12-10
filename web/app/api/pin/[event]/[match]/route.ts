import { setPinned } from "@/lib/db";
import { scope } from "../../../jobs/scope";

// Pinned match videos survive `kscout worker`'s prune (newest 25 unpinned are kept).
export async function POST(req: Request, ctx: RouteContext<"/api/pin/[event]/[match]">) {
  const who = await scope();
  if (who instanceof Response) return who;
  const { event, match } = await ctx.params;
  const b = (await req.json().catch(() => null)) as { pinned?: unknown } | null;
  if (typeof b?.pinned !== "boolean") return Response.json({ error: "pinned must be true/false" }, { status: 400 });
  const ok = await setPinned(decodeURIComponent(event), decodeURIComponent(match), b.pinned);
  return ok ? Response.json({ ok }) : Response.json({ error: "not found" }, { status: 404 });
}
