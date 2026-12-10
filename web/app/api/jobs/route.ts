import { createJob, hasDb, listJobs, practiceTaken } from "@/lib/db";
import { PRACTICE, parseJob } from "@/lib/jobs";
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
  if (p.job.event === PRACTICE) {
    const taken = await practiceTaken(p.job.matches.map((m) => m.match));
    if (taken) return Response.json({ error: `"${taken}" is already a practice session; pick another name` }, { status: 409 });
  }
  return Response.json({ id: await createJob(who.team, who.user, p.job) });
}
