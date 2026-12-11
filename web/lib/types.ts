// Mirrors out/<event>/<match>.json written by kscout/process.py (schema 1).
export type Alliance = "red" | "blue";
export type Slot = "R1" | "R2" | "B1" | "B2";
export type BallType = "pollen" | "nectar";
export type Counts = { pollen: number; nectar: number };
export type Sample = [t: number, x: number, y: number];
export type ImgBox = [t: number, x1: number, y1: number, x2: number, y2: number];

export type Tip = { t: number; period: "auto" | "teleop"; conf: number };

export type Shot = {
  id: number;
  t: number;
  slot: Slot | null;
  team: string | null;
  kind: "pollen" | "red_nectar" | "blue_nectar";
  ball: BallType;
  scored: boolean;
  hive: Alliance | null;
  period: "auto" | "teleop";
  conf: number;
  pts: [t: number, x: number, y: number][]; // image px
};

export type Robot = {
  slot: Slot;
  team: string | null;
  alliance: Alliance;
  leave: boolean | null;
  auto_park: boolean | null;
  teleop_park: boolean | null;
  tracked_pct: number;
  launched: Counts;
  scored: Counts;
  auto_launched: number;
  auto_scored: number;
  samples: Sample[];
  auto_path: Sample[];
  boxes: ImgBox[];
};

export type Flag = { t: number; kind: string; slot?: Slot; msg: string };

export type MatchData = {
  schema: 1;
  event: string;
  match: string;
  camera: string;
  video: string;
  video_offset_s: number;
  fps: number;
  width: number;
  height: number;
  processed_at: string;
  model: string;
  teams: Record<Slot, string>;
  tips: Record<Alliance, Tip[]>;
  shots: Shot[];
  robots: Robot[];
  flags: Flag[];
  field_visible?: number; // share of the field the camera sees (spec 011); missing on older runs
};

export type Box = [number, number, number, number];
export type Calib = {
  camera: string;
  width: number;
  height: number;
  corners: [number, number][]; // audience-left, audience-right, far-right, far-left
  hives: Record<Alliance, { crop: Box; cells: [Box, Box] }>;
};
