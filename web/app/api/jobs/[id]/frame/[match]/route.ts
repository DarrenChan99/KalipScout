import { getJobFrame } from "@/lib/db";
import { UUID, scope } from "../../../scope";

export async function GET(_req: Request, ctx: RouteContext<"/api/jobs/[id]/frame/[match]">) {
  const who = await scope();
  if (who instanceof Response) return who;
  const { id, match } = await ctx.params;
  const jpg = UUID.test(id) ? await getJobFrame(who.team, id, decodeURIComponent(match)) : null;
  if (!jpg) return new Response("no frame yet", { status: 404 });
  return new Response(new Uint8Array(jpg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
}
