import { mkdir, readFile, readdir, rename, writeFile, unlink } from "node:fs/promises";
import { existsSync, createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { MAX_UPLOAD_BYTES, parseFix } from "@/lib/jobs";
import { videoUrl, serveVideo } from "@/lib/video";
import { type VisionResult, type VideoJob, youtubeId } from "@/lib/vision";
import { UUID } from "../jobs/scope";

// Local handoff only. Workers publish status.json and result.json by atomic rename.
const root = path.resolve(".vision");
const local = (req: Request) => process.env.NODE_ENV === "development" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(req.url).hostname) &&
  (!req.headers.has("origin") || new URL(req.url).host === req.headers.get("origin")!.split("/")[2]);
const fail = (error: string, status = 400) => Response.json({ error }, { status });
const read = async (file: string) => JSON.parse(await readFile(file, "utf8"));
const samples = [
  { id:"sample-19", title:"Berkeley · Qualifier 19", file:"USCANOBEQ/Q19", camera:"job-756c677a" },
  { id:"sample", title:"Berkeley · Qualifier 17", file:"USCANOBEQ/Q17", camera:"berk-Q17" },
  { id:"sample-home", title:"Home practice · 401", file:"HOME/home401", camera:"job-d1115303" },
].map(s => ({ ...s, status:"done" as const, source:"upload" as const, sample:true }));

async function job(id: string): Promise<VideoJob> {
  const folder = path.join(root, id);
  const request = await read(path.join(folder, "request.json"));
  const status = path.join(folder, "status.json");
  const state = existsSync(status) ? await read(status) : {};
  return { ...request, ...state, id };
}

export async function GET(req: Request) {
  if (!local(req)) return fail("Local development only", 403);
  const query = new URL(req.url).searchParams;
  const id = query.get("id");
  const base = process.env.KSCOUT_ROOT;
  const available = samples.filter(s => base && existsSync(path.join(base,"out",s.file+".json")));
  const sample = available.find(s => s.id === id);
  if (!id) {
    const ids = existsSync(root) ? await readdir(root) : [];
    const jobs = await Promise.all(ids.filter(i => UUID.test(i) && existsSync(path.join(root,i,"request.json"))).map(job));
    jobs.sort((a,b) => (b.created ?? 0) - (a.created ?? 0));
    jobs.push(...available);
    return Response.json({ jobs });
  }
  if (sample && base) {
    const data: VisionResult = await read(path.join(base,"out",sample.file+".json"));
    // The old handheld run flagged 17k flights. Thin it for this clearly marked UI sample.
    if (data.shots.length > 500) data.shots = data.shots.filter((_,i) => i % Math.ceil(data.shots.length/100) === 0);
    const calib = path.join(base, "calib", sample.camera+".json");
    if (existsSync(calib)) {
      const { corners, hives } = await read(calib);
      const outline = ([x,y,r,b]: number[]) => [[x,y],[r,y],[r,b],[x,b]] as [number,number][];
      data.frames = [{ t: 0, field: corners, hives: { red: outline(hives.red.crop), blue: outline(hives.blue.crop) } }];
    }
    return Response.json({ data, video: videoUrl(data.event,data.match), job: sample });
  }
  if (!UUID.test(id)) return fail("Unknown video", 404);
  const folder = path.join(root,id);
  const item = await job(id);
  if (query.has("frame")) {
    return new Response(await readFile(path.join(folder,"frame.jpg")), { headers:{ "Content-Type":"image/jpeg" } });
  }
  if (query.has("video")) {
    const file = path.join(folder,"replay.mp4");
    return item.source === "upload" && existsSync(file) ? serveVideo(req,file) : fail("No replay",404);
  }
  const data: VisionResult = await read(path.join(folder,"result.json"));
  return Response.json({ job: item, data, video: item.source === "upload" ? "/api/vision?id="+id+"&video=1" : null });
}

export async function POST(req: Request) {
  if (!local(req)) return fail("Local development only",403);
  const target = new URL(req.url).searchParams.get("fix");
  if (target) {
    if (!UUID.test(target) || (await job(target)).status !== "needs-input") return fail("This fix is no longer needed.");
    const folder = path.join(root,target);
    const fix = parseFix(await req.json().catch(() => null));
    if (!fix) return fail("That answer isn’t complete. Try again.");
    await writeFile(path.join(folder,"fix.tmp"),JSON.stringify(fix));
    await rename(path.join(folder,"fix.tmp"),path.join(folder,"fix.json"));
    return Response.json({ ok: true });
  }
  const id = crypto.randomUUID();
  const folder = path.join(root,id);
  const name = new URL(req.url).searchParams.get("name");
  const item: VideoJob = { id, source: name ? "upload" : "youtube", title: name ?? "", created: Date.now(), status: "queued" };
  if (name) {
    const size = Number(req.headers.get("content-length"));
    if (!req.body || !req.headers.get("content-type")?.startsWith("video/") || !(size > 0 && size <= MAX_UPLOAD_BYTES))
      return fail("Choose a video up to 900 MB.");
    await mkdir(folder,{ recursive:true });
    const file = path.join(folder,"original");
    try {
      const reader = req.body.getReader();
      await pipeline(async function* () {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) return;
          yield value;
        }
      }, createWriteStream(file));
    } catch {
      await unlink(file).catch(() => {});
      return fail("Upload interrupted. Try again.");
    }
  } else {
    const { url } = await req.json();
    const key = youtubeId(url);
    if (!key) return fail("Paste a YouTube video link.");
    item.title = "YouTube · "+key;
    item.url = "https://www.youtube.com/watch?v="+key;
    await mkdir(folder,{ recursive:true });
  }
  await writeFile(path.join(folder,"pending.json"),JSON.stringify(item));
  await rename(path.join(folder,"pending.json"),path.join(folder,"request.json"));
  return Response.json(item);
}

