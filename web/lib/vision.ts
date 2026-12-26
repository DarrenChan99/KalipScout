import { isYoutube, type JobStatus } from "./jobs.ts";
import type { Alliance, MatchData, Robot, Sample, Slot } from "./types";

type Point = [number, number];
export type Moment = {
  id: string; t: number; kind: "launch" | "score" | "miss" | "bounce_out" | "tip" | "pickup" | "leave" | "park";
  alliance: Alliance | null; slot: Slot | null; conf: number | null;
  review?: boolean; shot_id?: string; pts?: Sample[];
  inferred?: boolean; // nobody saw this ball go in; the hive's tip proves it was there
  tip?: string | null; // id of that tip
};

export type Patterns = {
  distance_ft: number; top_speed_fps: number; cycle_s: number | null;
  cycles: { start: number; end: number; balls: number }[];
  shot_spots: { x: number; y: number; balls: number }[];
  stops: { x: number; y: number; s: number }[];
};
export type VisionRobot = Robot & { patterns?: Patterns };

// Times are seconds from match start. Points are pixels at the result resolution.
export type VisionResult = Omit<MatchData, "robots"> & {
  robots: VisionRobot[];
  events?: Moment[];
  frames?: { t: number; field?: Point[]; hives?: Partial<Record<Alliance, Point[]>> }[];
  youtube_id?: string;
  fix?: { kind: "start" | "field" | "robot"; t: number; message: string; slot?: Slot };
  error?: string;
  video_from_s?: number; // a match from a livestream: playback starts here, not at the start of the stream
  views?: Views & { seen: Point[]; not_seen: Point[] }; // only when the broadcast changed cameras
  scoreboard?: Record<Alliance,{ tips: { t: number }[] | null }>; // what the scorekeeper pressed, kept apart from our count
  check?: Check | null; // next to the official result; null: it couldn't be fetched
};
type Told = boolean | number;
/** How often a broadcast changed cameras in a match, the share of it (0 to 1) the hives were in view, and how much of it the robots could be followed. */
export type Views = { cuts: number; usable: number; robots: number };
export type Check = {
  agree: { what: string; value: Told }[]; differ: { what: string; ours: Told; official: Told; note?: string }[];
  unsure: { what: string; official: Told; at_least?: number }[]; cannot_tell: string[];
};

export type Correction = { action: "accept" | "wrong" } | { action: "assign"; slot: Slot | null };
export type Corrections = Record<string, Correction>;
export type Reviewed = Moment & { correction?: Correction };
export const sides = ["red", "blue"] as const;
export const sideOf = (slot: Slot): Alliance => slot.startsWith("R") ? "red" : "blue";
export const robotName = (data: VisionResult, slot: Slot) =>
  data.teams[slot] || (sideOf(slot) === "red" ? "Red " : "Blue ")+slot[1];
export function clock(t: number) {
  const s = Math.floor(Math.abs(t));
  return (t <= -1 ? "−" : "")+Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
}
/** A time in a long stream, 3:04:34, the way YouTube shows it. */
export function longClock(t: number) {
  const s = Math.max(0,Math.floor(t));
  return Math.floor(s/3600)+":"+String(Math.floor(s/60)%60).padStart(2,"0")+":"+String(s%60).padStart(2,"0");
}

export function moments(data: VisionResult): Moment[] {
  if (data.events) return [...data.events].sort((a,b) => a.t-b.t);
  const rows: Moment[] = [];
  for (const side of sides) {
    for (const tip of data.tips[side]) rows.push({
      id: `tip-${side}-${tip.t}`, kind: "tip", t: tip.t, alliance: side, slot: null, conf: tip.conf,
    });
  }
  for (const shot of data.shots) {
    const base = { shot_id: String(shot.id), slot: shot.slot, alliance: shot.slot ? sideOf(shot.slot) : shot.hive, conf: shot.conf };
    rows.push({ ...base, id: `launch-${shot.id}`, kind: "launch", t: shot.t, pts: shot.pts });
    rows.push({ ...base, id: `shot-${shot.id}`, kind: shot.scored ? "score" : "miss",
      t: shot.pts.at(-1)?.[0] ?? shot.t });
  }
  for (const robot of data.robots) {
    const base = { slot: robot.slot, alliance: robot.alliance, conf: null };
    if (robot.leave) rows.push({ ...base, id: "leave-"+robot.slot, t: 30, kind: "leave" });
    if (robot.teleop_park) rows.push({ ...base, id: "park-"+robot.slot, t: 158, kind: "park" });
  }
  return rows.sort((a,b) => a.t-b.t);
}

export function applyCorrections(events: Moment[], edits: Corrections): Reviewed[] {
  const credit = new Map<string, Slot | null>();
  for (const e of events) {
    const edit = edits[e.id];
    if (e.shot_id && edit?.action === "assign") credit.set(e.shot_id,edit.slot);
  }
  return events.map(event => {
    const correction = edits[event.id];
    if (event.kind === "tip") return { ...event, slot: null, correction };
    // Without the tip nothing says these balls were there.
    if (event.tip && edits[event.tip]?.action === "wrong") return { ...event, correction: { action: "wrong" } };
    if (correction?.action === "assign" || (event.shot_id && credit.has(event.shot_id))) {
      const slot = correction?.action === "assign" ? correction.slot : credit.get(event.shot_id!)!;
      if (slot && event.alliance && sideOf(slot) !== event.alliance) return event;
      return { ...event, slot, alliance: event.alliance ?? (slot && sideOf(slot)), correction };
    }
    return { ...event, correction };
  });
}

export function running(events: Reviewed[], t: number) {
  const current = events.filter(e => e.t <= t && e.correction?.action !== "wrong");
  return (side: Alliance | null, kind: Moment["kind"], slot?: Slot | null) =>
    current.filter(e => e.alliance === side && e.kind === kind && (slot === undefined || e.slot === slot));
}

/** Balls a robot likely scored: its own plus its share of those without a known shooter. The share is that of the
    whole match, which misplaced 16% of the balls when tested on 8 matches; an even split misplaced 30%. */
export function likely(now: Reviewed[], all: Reviewed[], slot: Slot) {
  const own = all.filter(e => e.slot === slot).length, known = all.filter(e => e.slot).length;
  if (known < 4 || known*3 < all.length) return null; // too few to say who scores the most
  return Math.round(now.filter(e => e.slot === slot).length+now.filter(e => !e.slot).length*(own+1)/(known+2));
}

/** Vision's own flag wins; older results have none, so fall back to no shooter or a weak read. */
export const needsCheck = (e: Reviewed) => !e.correction && (e.review ?? (
  (e.kind === "score" && !e.slot) || (["score","tip","miss"].includes(e.kind) && e.conf != null && e.conf < .7)));

/** Path driven between two times, cut where the robot was out of view, and where it was last seen. */
export function trail(samples: Sample[], from: number, to: number, gap = .5) {
  const lines: [number, number][][] = [];
  let last: Sample | undefined;
  for (const next of samples) {
    if (next[0] > to) {
      // Samples are 0.2 s apart: blend to the exact time so the robot moves smoothly.
      if (last && last[0] < to && next[0]-last[0] <= gap) {
        const k = (to-last[0])/(next[0]-last[0]);
        last = [to, last[1]+(next[1]-last[1])*k, last[2]+(next[2]-last[2])*k];
        if (last[0] >= from) lines.at(-1)?.push([last[1],last[2]]);
      }
      break;
    }
    if (next[0] >= from) {
      if (!lines.length || next[0]-last![0] > gap) lines.push([]);
      lines.at(-1)!.push([next[1],next[2]]);
    }
    last = next;
  }
  return { lines, at: last && { x:last[1], y:last[2], seen: to-last[0] <= gap } };
}

export type VideoJob = {
  id: string; title: string; status: JobStatus; source: "youtube" | "upload";
  url?: string; sample?: boolean; created?: number; error?: string; stage?: string; progress?: number;
  kind?: "stream"; found?: number; // a whole livestream, and how many matches it has
  // One match of a livestream: which stream, its place in the list, its start in the stream, teams and official id.
  stream?: string; n?: number; section?: number; teams?: Partial<Record<Slot,string>>; event?: string; official?: number;
  stream_s?: number; differ?: number; // length of the stream; differences to the official result
  cuts?: number; usable?: number; robots?: number; // see Views
  doubt?: string; // see doubtNote
  lost?: number; gap?: number; // the recording skips `lost` seconds, `gap` seconds into the match: nothing after that is reliable
};

/** What kscout/stream.py says about one match of a livestream. teams: red 1, red 2, blue 1, blue 2 (0 = unknown). */
export type StreamMatch = {
  start: number; match: string | null; id: number | null; teams: number[] | null; extra: string | null;
  named_by: "teams" | "time" | null; stopped: boolean | null; skips?: [number,number][];
};
export type StreamResult = {
  youtube_id: string; title?: string; duration_s?: number; event?: { code: string; name: string } | null;
  matches: StreamMatch[]; official?: number; missing?: string[]; fix?: { kind: "event"; message: string };
};
export const matchName = (m: StreamMatch, n: number) => m.match ?? "#"+(n+1);
export const lostSeconds = (m: StreamMatch) => Math.round((m.skips ?? []).reduce((s,[,lost]) => s+lost,0));
/** Seconds into the match up to which the recording is whole. The preview pictures that show a gap are 10 s apart. */
const gapAt = (m: StreamMatch) => Math.max(0,Math.round(Math.min(...(m.skips ?? []).map(([t]) => t))-m.start-10));
export const gapNote = (lost: number, gap: number) => `The recording skips ${lost} s in this match. Nothing after about ${clock(gap)} can be trusted.`;
export const viewNote = ({ cuts, usable, robots }: Partial<Views>) => cuts === undefined || usable === undefined || robots === undefined ? null :
  `Camera changes ${cuts === 1 ? "once" : cuts+" times"}. Hives were visible ${Math.round(usable*100)}% of the match, robots ${Math.round(robots*100)}%.`;
/** Set when Vision's tips and the scoreboard's don't add up: the field may be placed wrongly, so no number is certain. */
export const doubtNote = (data: Pick<VisionResult,"flags">) => data.flags.find(f => f.kind === "check_field")?.msg;
/** The scoreboard in the picture, named as such: it is the scorekeeper's count, not the camera's. */
export const boardNote = (b: VisionResult["scoreboard"]) => b?.red.tips && b.blue.tips ?
  `Scoreboard in the video: ${b.red.tips.length} red ${b.red.tips.length === 1 ? "tip" : "tips"}, ${b.blue.tips.length} blue. The scorekeeper’s count, not Vision’s.` : null;
/** A start that was stopped: the same match was started again. */
export const isRestart = (m: StreamMatch) => m.extra === "started again";
export const isPractice = (m: StreamMatch) => !!m.extra?.startsWith("before");
/** What the stream covers. It may show one day of several, so only matches played during it count as not found. */
export function covers({ matches, official, missing = [], event }: StreamResult) {
  const real = matches.filter(m => !isRestart(m) && !isPractice(m)), named = real.filter(m => m.match && !m.extra);
  const n = (k: number) => k+(k === 1 ? " match" : " matches");
  if (!named.length) return n(real.length)+(event ? ". None fits the official schedule" : ". No official schedule, so they have no names");
  const [a,b] = [named[0],named.at(-1)!].map(m => m.match);
  return (a === b ? a : `${a} to ${b}`)+", "+n(named.length)+(missing.length ? " · Played but not found: "+missing.join(", ") : official ? " · None missing" : "");
}

/** The analysis job for match n of a livestream. Everything comes from the stream's own list, nothing from the browser. */
export function matchJob(stream: VideoJob, data: StreamResult, n: number): Omit<VideoJob,"id" | "status" | "created"> {
  const m = data.matches[n], lost = lostSeconds(m);
  const teams = Object.fromEntries((["R1","R2","B1","B2"] as const).flatMap((s,i) => m.teams?.[i] ? [[s,String(m.teams[i])]] : []));
  return {
    source: "youtube", url: stream.url, stream: stream.id, n, section: m.start,
    title: matchName(m,n)+" · "+(data.event?.name ?? data.title ?? stream.title),
    ...(Object.keys(teams).length && { teams }),
    // A start that was stopped or practice has no official result of its own.
    ...(data.event && m.id != null && !m.extra && { event: data.event.code, official: m.id }),
    ...(data.duration_s && { stream_s: data.duration_s }),
    ...(lost && { lost, gap: gapAt(m) }),
  };
}
/** Short marks for what is unusual about a match, each with a sentence that explains it. */
export function marks(m: StreamMatch): { short: string; long: string }[] {
  const lost = lostSeconds(m), again = /\((\d+)\)$/.exec(m.match ?? "");
  return [
    lost && { short: "Unreliable after "+clock(gapAt(m)), long: gapNote(lost,gapAt(m)) },
    isRestart(m) && { short: "Restarted", long: "This start didn’t count. The match was started again later." },
    m.stopped && { short: "Stopped", long: "The closing sounds are missing, so this start was probably stopped early." },
    again && { short: "Replay", long: "Played again after a tie or a problem." },
    isPractice(m) && { short: "Practice?", long: "This was before the first official match, so it may be practice." },
    m.extra === "not on the schedule" && { short: "Not on schedule", long: "No official match fits this one." },
  ].filter(x => !!x);
}
/** The newest job of every match, by its place in the stream's list. */
export function newest(jobs: VideoJob[]) {
  const out = new Map<number, VideoJob>();
  for (const j of jobs) if (j.n != null && (j.created ?? 0) >= (out.get(j.n)?.created ?? 0)) out.set(j.n,j);
  return out;
}
/** "red tips in AUTO" -> { side:"red", what:"Tips in AUTO" }, "8400 left the wall" -> { team:"8400", what:"Left the wall" } */
export function subject(what: string) {
  const [, who, rest] = /^(red|blue|\d+) (.+)$/.exec(what) ?? [null,"",what];
  return { side: who === "red" || who === "blue" ? who as Alliance : null, team: /^\d/.test(who) ? who : null, what: rest[0].toUpperCase()+rest.slice(1) };
}
export const told = (v: Told) => typeof v === "number" ? String(v) : v ? "Yes" : "No";
export function youtubeId(url?: string) {
  if (!url || !isYoutube(url)) return null;
  const u = new URL(url);
  const id = u.hostname === "youtu.be" ? u.pathname.slice(1) :
    u.pathname === "/watch" ? u.searchParams.get("v") : /^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

