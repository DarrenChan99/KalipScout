import { hasDb, rerun } from "@/lib/db";
import { requireMember } from "@/lib/auth";

// Leads: process this match's video again into a new run (the Mac needs its cut; no download, no video upload).
export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const g = await requireMember("lead");
  if (g instanceof Response) return g;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof b.event !== "string" || typeof b.match !== "string") return Response.json({ error: "event, match required" }, { status: 400 });
  const r = await rerun(g.open ? null : g.s.teamId, g.open ? null : g.s.userId, b.event, b.match);
  return "error" in r ? Response.json(r, { status: 409 }) : Response.json(r);
}
