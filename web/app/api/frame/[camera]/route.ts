import { getFrame } from "@/lib/db";

export async function GET(_req: Request, ctx: RouteContext<"/api/frame/[camera]">) {
  const { camera } = await ctx.params;
  const jpg = await getFrame(decodeURIComponent(camera));
  if (!jpg) return new Response("no frame; run `kscout frame <video> --camera <id>`", { status: 404 });
  return new Response(new Uint8Array(jpg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-store" } });
}
