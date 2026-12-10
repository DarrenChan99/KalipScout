import { deleteMatch, dropVideo, hasDb } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { dropBlob } from "@/lib/blob";

// Admins: DELETE = all vision output for the match; ?video=only = just the 480p video (stats stay).
export async function DELETE(req: Request, ctx: RouteContext<"/api/vision/match/[event]/[match]">) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const g = await requireMember("admin");
  if (g instanceof Response) return g;
  const p = await ctx.params, event = decodeURIComponent(p.event), match = decodeURIComponent(p.match);
  if (new URL(req.url).searchParams.get("video") === "only") {
    const url = await dropVideo(event, match);
    if (url === undefined) return Response.json({ error: "not found" }, { status: 404 });
    await dropBlob(url);
    return Response.json({ ok: true });
  }
  const m = await deleteMatch(event, match);
  if (!m) return Response.json({ error: "not found" }, { status: 404 });
  await dropBlob(m.video);
  return Response.json({ ok: true });
}
