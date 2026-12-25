import type { NextRequest } from "next/server";
import { videoFile, serveVideo } from "@/lib/video";

// Range support (206) is what makes <video> seeking work.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/video/[event]/[match]">) {
  const { event, match } = await ctx.params;
  const f = videoFile(decodeURIComponent(event), decodeURIComponent(match));
  if (!f) return new Response("video not on this machine", { status: 404 });
  return serveVideo(req, f);
}
