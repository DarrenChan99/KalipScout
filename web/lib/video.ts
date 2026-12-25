import { createReadStream, statSync } from "node:fs";
import { Readable } from "node:stream";
import { existsSync } from "node:fs";
import path from "node:path";

// Video plays only where the files are: the scouting laptop sets KSCOUT_ROOT to the repo root.
export function videoFile(event: string, match: string): string | null {
  const root = process.env.KSCOUT_ROOT;
  if (!root || /[/\\]|\.\./.test(event + match)) return null; // no path traversal
  const f = path.join(root, "data", "matches", event, `${match}.mp4`);
  return existsSync(f) ? f : null;
}

export const videoUrl = (event: string, match: string) =>
  videoFile(event, match) ? `/api/video/${encodeURIComponent(event)}/${encodeURIComponent(match)}` : null;

export function serveVideo(req: Request, f: string) {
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
