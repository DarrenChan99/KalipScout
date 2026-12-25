// Pure validation for Record-page jobs (vision_job / vision_job_match in db/schema.sql). No imports: tested by node --test.

export type JobStatus = "uploading" | "queued" | "fetching" | "needs-input" | "processing" | "done" | "failed";
export type Slot = "R1" | "R2" | "B1" | "B2";
export type Tap = { slot: Slot; x: number; y: number };
export type JobMatchIn = { match: string; start_s: number; teams: number[] };
export type JobIn = { source: "youtube" | "upload"; url: string | null; event: string; matches: JobMatchIn[] };

export const SLOTS: Slot[] = ["R1", "R2", "B1", "B2"];
export const MAX_UPLOAD_BYTES = 900 * 1024 * 1024; // leaves room under Vercel Hobby Blob's 1 GB
export const MAX_MATCHES = 20;
/** Slot value: a robot is there but nobody typed its team number (practice). 0 = no robot. kscout/worker.py maps both to None. */
export const NO_NUMBER = -1;
/** Event key for practice videos: no FIRST schedule, never written to team stats (kscout/db.py). */
export const PRACTICE = "PRACTICE";
/** Default practice session name, e.g. p1210-1532. */
export const practiceSlug = (d = new Date()) =>
  `p${[d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("")}-${[d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, "0")).join("")}`;
const OFFLINE_MS = 2 * 60_000; // kscout/worker.py STALE
const NAME = /^[A-Za-z0-9-]{1,16}$/; // match / event names end up in file paths on the Mac

const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"]);
function url(u: unknown): URL | null {
  try { return typeof u === "string" ? new URL(u) : null; } catch { return null; }
}
export const isYoutube = (u: unknown) => { const x = url(u); return !!x && x.protocol === "https:" && YT_HOSTS.has(x.hostname); };
export const isBlobUrl = (u: unknown) => { const x = url(u); return !!x && x.protocol === "https:" && x.hostname.endsWith(".blob.vercel-storage.com"); };

export function parseJob(b: unknown): { ok: true; job: JobIn } | { ok: false; error: string } {
  const o = (b ?? {}) as Record<string, unknown>;
  if (o.source !== "youtube" && o.source !== "upload") return { ok: false, error: "source must be youtube or upload" };
  if (o.source === "youtube" && !isYoutube(o.url)) return { ok: false, error: "not a YouTube link" };
  const event = typeof o.event === "string" ? o.event.trim().toUpperCase() : "";
  if (!NAME.test(event)) return { ok: false, error: "pick an event" };
  const ms = Array.isArray(o.matches) ? o.matches : [];
  if (!ms.length || ms.length > MAX_MATCHES) return { ok: false, error: `mark 1-${MAX_MATCHES} matches` };
  const matches: JobMatchIn[] = [];
  for (const raw of ms) {
    const m = (raw ?? {}) as Record<string, unknown>;
    const match = typeof m.match === "string" ? m.match.trim() : "";
    if (!NAME.test(match)) return { ok: false, error: "match names: letters, digits, dashes" };
    if (matches.some((x) => x.match === match)) return { ok: false, error: `${match} is marked twice` };
    if (typeof m.start_s !== "number" || !Number.isFinite(m.start_s) || m.start_s < 0) return { ok: false, error: `${match}: bad start time` };
    const teams = Array.isArray(m.teams) ? m.teams : [];
    if (teams.length !== 4 || !teams.every((t) => Number.isInteger(t) && t >= NO_NUMBER && t < 1e6)) return { ok: false, error: `${match}: need 4 team numbers (0 = none)` };
    if (!teams.some((t) => t !== 0)) return { ok: false, error: `${match}: pick at least one robot` };
    matches.push({ match, start_s: m.start_s, teams: teams as number[] });
  }
  return { ok: true, job: { source: o.source, url: o.source === "youtube" ? (o.url as string) : null, event, matches } };
}

/** Taps in frame pixels: distinct slots, inside the frame. null = invalid. */
export function parseTaps(b: unknown, w: number, h: number): Tap[] | null {
  if (!Array.isArray(b) || b.length > 4) return null;
  const out: Tap[] = [];
  for (const raw of b) {
    const t = (raw ?? {}) as Record<string, unknown>;
    if (!SLOTS.includes(t.slot as Slot) || out.some((x) => x.slot === t.slot)) return null;
    const x = Number(t.x), y = Number(t.y);
    if (!(x >= 0 && x < w && y >= 0 && y < h)) return null;
    out.push({ slot: t.slot as Slot, x: Math.round(x), y: Math.round(y) });
  }
  return out;
}

export type VisionFix = { kind: "start" | "field"; video_s: number; t: number; points: [number, number][] } | { kind: "event"; event: string | null };
/** A person's answer to "where does the match start", "where are the four field corners" or, for a livestream,
    "which event is this" (event null: it has no official schedule). null = not usable. */
export function parseFix(b: unknown): VisionFix | null {
  const o = (b ?? {}) as Record<string, unknown>;
  if (o.kind === "event") {
    const event = typeof o.event === "string" ? o.event.trim().toUpperCase() : null;
    return (event ? NAME.test(event) : o.event === null) ? { kind: "event", event } : null;
  }
  const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!num(o.video_s) || o.video_s < 0 || !num(o.t)) return null;
  const points = Array.isArray(o.points) ? o.points : [];
  if (!points.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => num(v) && v >= 0 && v <= 8192))) return null;
  if (o.kind === "start" ? points.length > 0 : o.kind !== "field" || points.length !== 4) return null;
  return { kind: o.kind as "start" | "field", video_s: o.video_s, t: o.t, points };
}

/** Which matches of a livestream to analyze: places in its list, in playing order. null = not usable. */
export function parsePicks(b: unknown, total: number): number[] | null {
  if (!Array.isArray(b) || !b.length || !b.every(n => Number.isInteger(n) && n >= 0 && n < total)) return null;
  return [...new Set<number>(b)].sort((x,y) => x-y);
}

const ACTIVE: JobStatus[] = ["queued", "fetching", "processing"];
/** Worker-side states with neither a heartbeat nor a status change for 2 min: the Mac worker is off. */
export function isOffline(status: JobStatus, workerAt: string | null, statusAt: string, now = Date.now()) {
  if (!ACTIVE.includes(status)) return false;
  const last = Math.max(workerAt ? Date.parse(workerAt) : 0, Date.parse(statusAt));
  return now - last > OFFLINE_MS;
}

export type WorkerRow = { seen_at: string; job_id: string | null; poll_s?: number };
export type WorkerState = "offline" | "busy" | "this" | "idle";
const ONLINE_MS = 45_000; // worker polls every 5 s and beats every 10 s; prune can delay a poll
/** Worker-side statuses: the only ones a page needs to keep polling for. */
export const WAITING: JobStatus[] = ["uploading", "queued", "fetching", "processing"];
/** What the Mac worker is doing from this job's point of view (vision_worker row; null = never ran). */
export function workerState(w: WorkerRow | null, jobId: string, now = Date.now()): WorkerState {
  // An idle worker polls every poll_s (e.g. 10 min, so Neon can sleep): late only past that plus slack.
  if (!w || now - Date.parse(w.seen_at) >= Math.max(ONLINE_MS, ((w.poll_s ?? 5) + 30) * 1000)) return "offline";
  return w.job_id === jobId ? "this" : w.job_id ? "busy" : "idle";
}

/** A job can be deleted unless the Mac worker is on it right now (a stale fetching/processing job counts as abandoned). */
export const canDeleteJob = (status: JobStatus, workerAt: string | null, statusAt: string, now = Date.now()) =>
  !["fetching", "processing"].includes(status) || isOffline(status, workerAt, statusAt, now);

/** Optional free text from a request body: undefined = not sent (leave as is), null = cleared, else trimmed to `max`. */
export function text(v: unknown, max = 2000): string | null | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s || null;
}
