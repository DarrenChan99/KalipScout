import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import { videoFile } from "@/lib/video";

// Range support (206) is what makes <video> seeking work.
export async function GET(req: NextRequest, ctx: RouteContext<"/api/video/[event]/[match]">) {
  const { event, match } = await ctx.params;
  const f = videoFile(decodeURIComponent(event), decodeURIComponent(match));
  if (!f) return new Response("video not on this machine", { status: 404 });
  const size = statSync(f).size;
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
  const head = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
  if (!range) {
    const body = Readable.toWeb(createReadStream(f)) as ReadableStream;
    return new Response(body, { headers: { ...head, "Content-Length": String(size) } });
  }
  let start = range[1] ? Number(range[1]) : size - Number(range[2]);
  let end = range[1] && range[2] ? Number(range[2]) : size - 1;
  start = Math.max(0, start);
  end = Math.min(end, size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  const body = Readable.toWeb(createReadStream(f, { start, end })) as ReadableStream;
  return new Response(body, {
    status: 206,
    headers: { ...head, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
  });
}
