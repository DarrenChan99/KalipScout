import { hasDb, makeCurrent, updateRun } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { text } from "@/lib/jobs";
import { UUID } from "../../jobs/scope";

// Leads: { name?, comment? } edits a run; { current: true } shows it in Match Review and uses it for team stats.
export async function PATCH(req: Request, ctx: RouteContext<"/api/runs/[id]">) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const g = await requireMember("lead");
  if (g instanceof Response) return g;
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "bad run id" }, { status: 400 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ok = b.current === true ? await makeCurrent(id) : await updateRun(id, { name: text(b.name, 80), comment: text(b.comment) });
  return ok ? Response.json({ ok }) : Response.json({ error: "not found" }, { status: 404 });
}
