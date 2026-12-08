import { getCamera, saveCalib } from "@/lib/db";
import type { Calib } from "@/lib/types";

const box = (b: unknown) => Array.isArray(b) && b.length === 4 && b.every((v) => Number.isFinite(v));

export async function POST(req: Request, ctx: RouteContext<"/api/calib/[camera]">) {
  const id = decodeURIComponent((await ctx.params).camera);
  const cam = await getCamera(id);
  if (!cam) return Response.json({ error: "unknown camera" }, { status: 404 });
  const c = (await req.json()) as Calib;
  const ok =
    Array.isArray(c.corners) && c.corners.length === 4 &&
    c.corners.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) &&
    (["red", "blue"] as const).every((a) => box(c.hives?.[a]?.crop) && c.hives[a].cells?.length === 2 && c.hives[a].cells.every(box));
  if (!ok) return Response.json({ error: "need 4 corners, and a crop + 2 cells per hive" }, { status: 400 });
  await saveCalib(id, { camera: id, width: cam.width, height: cam.height, corners: c.corners, hives: c.hives });
  return Response.json({ ok: true });
}
