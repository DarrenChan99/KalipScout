import { deleteJob, getJob, markUploaded, retryJob, setTaps, startJob } from "@/lib/db";
import { dropBlob } from "@/lib/blob";
import { isBlobUrl, isOffline, parseTaps, workerState } from "@/lib/jobs";
import { UUID, scope } from "../scope";

export async function GET(_req: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const who = await scope();
  if (who instanceof Response) return who;
  const { id } = await ctx.params;
  const job = UUID.test(id) ? await getJob(who.team, id) : null;
  if (!job) return Response.json({ error: "not found" }, { status: 404 });
  // Only the state, last-seen time and queue position leave the server: never which job (or team) the worker is on.
  const { worker, ahead, ...rest } = job;
  return Response.json({
    ...rest, offline: isOffline(job.status, job.worker_at, job.status_at),
    worker: { state: workerState(worker, job.id), seen_at: worker ? new Date(worker.seen_at).toISOString() : null, poll_s: worker?.poll_s ?? 5, ahead },
  });
}

// One POST for the member's actions: { action: "uploaded", url } | { action: "taps", match, taps } | "start" | "retry".
export async function POST(req: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const who = await scope();
  if (who instanceof Response) return who;
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "not found" }, { status: 404 });
  const b = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  let ok = false, error = "job isn't waiting for that";
  if (b.action === "uploaded") {
    if (!isBlobUrl(b.url)) return Response.json({ error: "bad upload url" }, { status: 400 });
    ok = await markUploaded(who.team, id, b.url as string);
  } else if (b.action === "taps") {
    const job = await getJob(who.team, id);
    const taps = job?.width && job.height ? parseTaps(b.taps, job.width, job.height) : null;
    if (!taps || typeof b.match !== "string") return Response.json({ error: "bad taps" }, { status: 400 });
    ok = await setTaps(who.team, id, b.match, taps);
  } else if (b.action === "start") {
    ok = await startJob(who.team, id);
    error = "calibrate the camera and tap robots in every match first";
  } else if (b.action === "retry") {
    ok = await retryJob(who.team, id);
  } else return Response.json({ error: "unknown action" }, { status: 400 });
  return ok ? Response.json({ ok }) : Response.json({ error }, { status: 409 });
}

// Any member throws away their team's recording (job, taps, frames, upload blob). Stats it produced stay.
export async function DELETE(_req: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const who = await scope();
  if (who instanceof Response) return who;
  const { id } = await ctx.params;
  const r = UUID.test(id) ? await deleteJob(who.team, id) : null;
  if (!r) return Response.json({ error: "not found, or the Mac is working on it right now" }, { status: 409 });
  await dropBlob(r.upload);
  return Response.json({ ok: true });
}
