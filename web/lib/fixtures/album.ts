// Mockup fixture: a fake team space and its run album. Shapes mirror the planned
// team_space / run tables (plan step 4) so live data swaps in without a rewrite.

export type RunStatus = "uploading" | "queued" | "processing" | "done" | "needs-review" | "failed";
export type Run = {
  id: string; mode: "match" | "solo"; title: string; sub: string; status: RunStatus; progress?: number;
  event?: string; match?: number; teams: number[];
};

export const TEAM_SPACE = {
  name: "BIOBUZZ", ftcNumber: 23346, joinCode: "K7QM-4XRT-2P",
  members: ["Darren", "Maya", "Leo", "Priya"],
};

export const RUNS: Run[] = [
  { id: "r3", mode: "match", title: "Q10 · NorCal Berkeley QT", sub: "Match · 31131, 37338 vs 23292, 13356", status: "uploading", progress: 0.62, event: "USCANOBEQ", match: 10, teams: [31131, 37338, 23292, 13356] },
  { id: "r2", mode: "solo", title: "Solo · intake tune #3", sub: "23346 · shop · 2:41", status: "processing", teams: [23346] },
  { id: "r1", mode: "match", title: "Q9 · NorCal Berkeley QT", sub: "Match · 20163, 23543 vs 27497, 30594", status: "done", event: "USCANOBEQ", match: 9, teams: [20163, 23543, 27497, 30594] },
];
