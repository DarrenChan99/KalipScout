import { setShotFlag } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { UUID } from "../jobs/scope";

// "This shot is wrong" on one run's shot (ids index that run's shots).
export async function POST(req: Request) {
  const g = await requireMember();
  if (g instanceof Response) return g;
  const b = await req.json().catch(() => ({}));
  if (typeof b.run_id !== "string" || !UUID.test(b.run_id) || !Number.isInteger(b.shot_id))
    return Response.json({ error: "run_id, shot_id required" }, { status: 400 });
  await setShotFlag(b.run_id, b.shot_id, Boolean(b.on), typeof b.note === "string" ? b.note : undefined);
  return Response.json({ ok: true });
}
