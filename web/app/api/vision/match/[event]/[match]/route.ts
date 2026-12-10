import { deleteMatch, dropVideo, hasDb, updateSession } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { dropBlob } from "@/lib/blob";
import { text } from "@/lib/jobs";

// Leads: { name?, notes? } for the session (one video and all its runs).
export async function PATCH(req: Request, ctx: RouteContext<"/api/vision/match/[event]/[match]">) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const g = await requireMember("lead");
  if (g instanceof Response) return g;
  const p = await ctx.params;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ok = await updateSession(decodeURIComponent(p.event), decodeURIComponent(p.match), { name: text(b.name, 80), notes: text(b.notes) });
  return ok ? Response.json({ ok }) : Response.json({ error: "not found" }, { status: 404 });
}

// Admins: DELETE = all vision output for the match. Leads too: ?video=only = just the 480p video (stats stay).
export async function DELETE(req: Request, ctx: RouteContext<"/api/vision/match/[event]/[match]">) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const videoOnly = new URL(req.url).searchParams.get("video") === "only";
  const g = await requireMember(videoOnly ? "lead" : "admin"); // dropping a video keeps every stat: lead scouts may
  if (g instanceof Response) return g;
  const p = await ctx.params, event = decodeURIComponent(p.event), match = decodeURIComponent(p.match);
  if (videoOnly) {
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
