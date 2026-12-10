import { addTruth, deleteTruth, hasDb, listTruth } from "@/lib/db";
import { requireMember } from "@/lib/auth";
import { SLOTS, type Slot } from "@/lib/jobs";

// Ground-truth shot taps on a video (match time), scored against every run in Match Review.
async function who(ctx: RouteContext<"/api/truth/[event]/[match]">) {
  if (!hasDb()) return Response.json({ error: "no database" }, { status: 503 });
  const g = await requireMember();
  if (g instanceof Response) return g;
  const p = await ctx.params;
  return { event: decodeURIComponent(p.event), match: decodeURIComponent(p.match), user: g.open ? null : g.s.userId };
}

export async function GET(_req: Request, ctx: RouteContext<"/api/truth/[event]/[match]">) {
  const w = await who(ctx);
  if (w instanceof Response) return w;
  return Response.json({ taps: await listTruth(w.event, w.match) });
}

export async function POST(req: Request, ctx: RouteContext<"/api/truth/[event]/[match]">) {
  const w = await who(ctx);
  if (w instanceof Response) return w;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const t = Number(b.t), slot = b.slot ?? null;
  if (!(t >= -5 && t <= 600) || (b.kind !== "scored" && b.kind !== "missed") || (slot !== null && !SLOTS.includes(slot as Slot)))
    return Response.json({ error: "t, kind (scored|missed), slot (R1..B2 or null)" }, { status: 400 });
  const id = await addTruth(w.event, w.match, { t: Math.round(t * 100) / 100, kind: b.kind, slot: slot as string | null }, w.user);
  return id ? Response.json({ id }) : Response.json({ error: "no such match" }, { status: 404 });
}

export async function DELETE(req: Request, ctx: RouteContext<"/api/truth/[event]/[match]">) {
  const w = await who(ctx);
  if (w instanceof Response) return w;
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id)) return Response.json({ error: "id required" }, { status: 400 });
  return (await deleteTruth(w.event, w.match, id)) ? Response.json({ ok: true }) : Response.json({ error: "not found" }, { status: 404 });
}
