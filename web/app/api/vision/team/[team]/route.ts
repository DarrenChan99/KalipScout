import { clearTeam, hasDb } from "@/lib/db";
import { requireMember } from "@/lib/auth";

// Admins: clear a team's vision stats, all matches or ?event=&match= for one.
export async function DELETE(req: Request, ctx: RouteContext<"/api/vision/team/[team]">) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const g = await requireMember("admin");
  if (g instanceof Response) return g;
  const team = Number((await ctx.params).team);
  if (!Number.isInteger(team)) return Response.json({ error: "bad team" }, { status: 400 });
  const q = new URL(req.url).searchParams, event = q.get("event"), match = q.get("match");
  if (!event !== !match) return Response.json({ error: "event and match go together" }, { status: 400 });
  return Response.json({ deleted: await clearTeam(team, event ?? undefined, match ?? undefined) });
}
