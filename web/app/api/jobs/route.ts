import { createJob, hasDb, listJobs } from "@/lib/db";
import { parseJob } from "@/lib/jobs";
import { scope } from "./scope";

export async function GET() {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const who = await scope();
  if (who instanceof Response) return who;
  return Response.json({ jobs: await listJobs(who.team) });
}

export async function POST(req: Request) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const who = await scope();
  if (who instanceof Response) return who;
  const p = parseJob(await req.json().catch(() => null));
  if (!p.ok) return Response.json({ error: p.error }, { status: 400 });
  return Response.json({ id: await createJob(who.team, who.user, p.job) });
}
