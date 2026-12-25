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
};
export function youtubeId(url?: string) {
  if (!url || !isYoutube(url)) return null;
  const u = new URL(url);
  const id = u.hostname === "youtu.be" ? u.pathname.slice(1) :
    u.pathname === "/watch" ? u.searchParams.get("v") : /^\/(?:shorts|embed|live)\/([^/]+)/.exec(u.pathname)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

