// Runs (010). No imports: tested by node --test against rows kscout/db.py robot_rows made (tests/fixtures/robot_rows.json).

const POINTS = { pollen: 2.5, nectar: 5.0 }; // kscout/game.py POINTS
const PRACTICE = "PRACTICE"; // lib/jobs.ts PRACTICE

type Counts = { pollen: number; nectar: number };
type RunRobot = {
  slot: string; team: string | number | null; alliance: "red" | "blue"; samples: unknown[];
  leave: boolean | null; auto_park: boolean | null; teleop_park: boolean | null;
  launched: Counts; scored: Counts; auto_launched: number; auto_scored: number; tracked_pct: number; auto_path: unknown;
};
export type RunData = { event: string; match: string; robots: RunRobot[]; tips: Record<string, { period: string }[]> };

/** vision_robot_match rows for one run, column order as in kscout/db.py robot_rows (auto_path as JSON text). */
export function robotRows(m: RunData) {
  if (m.event === PRACTICE) return [];
  const tips = (a: string, p: string) => (m.tips[a] ?? []).filter((x) => x.period === p).length;
  return m.robots.filter((r) => r.team && r.samples?.length).map((r) => [
    m.event, m.match, Number(r.team), r.alliance, r.slot, r.leave, r.auto_park, r.teleop_park,
    r.launched.pollen, r.launched.nectar, r.scored.pollen, r.scored.nectar, r.auto_launched, r.auto_scored,
    tips(r.alliance, "auto"), tips(r.alliance, "teleop"), r.tracked_pct, JSON.stringify(r.auto_path),
    POINTS.pollen * r.scored.pollen + POINTS.nectar * r.scored.nectar,
  ] as const);
}
