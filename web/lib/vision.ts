import { isYoutube, type JobStatus } from "./jobs.ts";
import type { Alliance, MatchData, Sample, Slot } from "./types";

type Point = [number, number];
export type Moment = {
  id: string; t: number; kind: "launch" | "score" | "miss" | "bounce_out" | "tip" | "pickup" | "leave" | "park";
  alliance: Alliance | null; slot: Slot | null; conf: number | null;
  review?: boolean; shot_id?: string; pts?: Sample[];
};

// Times are seconds from match start. Points are pixels at the result resolution.
export type VisionResult = MatchData & {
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

export function confidence(events: Reviewed[]) {
  if (!events.length) return "—";
  const model = events.filter(e => !e.correction);
  if (!model.length) return "Checked";
  if (model.some(e => e.conf == null)) return "Unrated";
  return Math.round(Math.min(...model.map(e => e.conf!)) * 100) + "%";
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

