import { setShotFlag } from "@/lib/db";

export async function POST(req: Request) {
  const b = await req.json();
  if (typeof b.event !== "string" || typeof b.match !== "string" || !Number.isInteger(b.shot_id))
    return Response.json({ error: "event, match, shot_id required" }, { status: 400 });
  await setShotFlag(b.event, b.match, b.shot_id, Boolean(b.on), typeof b.note === "string" ? b.note : undefined);
  return Response.json({ ok: true });
}
