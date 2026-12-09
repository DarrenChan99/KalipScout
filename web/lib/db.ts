import postgres from "postgres";
import type { Calib, MatchData } from "./types";

// One pooled client per server instance. Works with Neon and with a local Postgres.
const g = globalThis as unknown as { _sql?: postgres.Sql };
export const sql = (g._sql ??= postgres(process.env.DATABASE_URL ?? "postgres://invalid", {
  max: 3,
  idle_timeout: 20,
  connect_timeout: 8,
  ssl: process.env.DATABASE_URL?.includes("neon.tech") ? "require" : undefined,
}));

export const hasDb = () => Boolean(process.env.DATABASE_URL);

export type MatchRow = {
  event: string;
  match: string;
  teams: Record<string, string>;
  tips_red: number;
  tips_blue: number;
  shots: number;
  scored: number;
  flags: number;
  flagged_shots: number;
  processed_at: string;
};

export async function listMatches(): Promise<MatchRow[]> {
  return sql<MatchRow[]>`
    select m.event, m.match, m.data->'teams' as teams,
      jsonb_array_length(m.data->'tips'->'red')::int as tips_red,
      jsonb_array_length(m.data->'tips'->'blue')::int as tips_blue,
      jsonb_array_length(m.data->'shots')::int as shots,
      (select count(*) from jsonb_array_elements(m.data->'shots') s where (s->>'scored')::boolean)::int as scored,
      jsonb_array_length(m.data->'flags')::int as flags,
      (select count(*) from vision_shot_flag f where f.event = m.event and f.match = m.match)::int as flagged_shots,
      m.data->>'processed_at' as processed_at
    from vision_match m
    order by m.event, length(m.match), m.match`;
}

export async function getMatch(event: string, match: string) {
  const [row] = await sql<{ data: MatchData }[]>`
    select data from vision_match where event = ${event} and match = ${match}`;
  if (!row) return null;
  const flagged = await sql<{ shot_id: number; note: string | null }[]>`
    select shot_id, note from vision_shot_flag where event = ${event} and match = ${match}`;
  return { data: row.data, flagged };
}

export type TeamMatchRow = {
  event: string;
  match: string;
  alliance: "red" | "blue";
  slot: string;
  leave: boolean | null;
  auto_park: boolean | null;
  teleop_park: boolean | null;
  launched_pollen: number;
  launched_nectar: number;
  scored_pollen: number;
  scored_nectar: number;
  auto_launched: number;
  auto_scored: number;
  tips_alliance_auto: number;
  tips_alliance_teleop: number;
  tracked_pct: number | null;
  auto_path: [number, number, number][];
  est_points: number | null;
};

export async function getTeam(team: number): Promise<TeamMatchRow[]> {
  return sql<TeamMatchRow[]>`
    select event, match, alliance, slot, leave, auto_park, teleop_park, launched_pollen, launched_nectar,
      scored_pollen, scored_nectar, auto_launched, auto_scored, tips_alliance_auto, tips_alliance_teleop,
      tracked_pct, auto_path, est_points
    from vision_robot_match where team = ${team}
    order by event, length(match), match`;
}

export type TeamSummary = {
  team: number;
  matches: number;
  launched: number;
  scored: number;
  launched_pollen: number;
  launched_nectar: number;
  leave_rate: number | null;
  park_rate: number | null;
  points: number | null;
  scores_nectar: boolean;
};

export async function listTeams(): Promise<TeamSummary[]> {
  return sql<TeamSummary[]>`
    select team, count(*)::int as matches,
      (sum(launched_pollen + launched_nectar) / count(*)::float) as launched,
      (sum(scored_pollen + scored_nectar) / count(*)::float) as scored,
      (sum(launched_pollen) / count(*)::float) as launched_pollen,
      (sum(launched_nectar) / count(*)::float) as launched_nectar,
      avg(leave::int)::float as leave_rate,
      avg(teleop_park::int)::float as park_rate,
      avg(est_points)::float as points,
      bool_or(scored_nectar > 0) as scores_nectar
    from vision_robot_match group by team order by points desc nulls last, launched desc`;
}

export async function listCameras() {
  return sql<{ id: string; width: number | null; height: number | null; calibrated: boolean; updated_at: string }[]>`
    select id, width, height, calib is not null as calibrated, updated_at from camera order by id`;
}

export async function getCamera(id: string) {
  const [row] = await sql<{ id: string; width: number; height: number; calib: Calib | null; has_frame: boolean }[]>`
    select id, width, height, calib, frame_jpeg is not null as has_frame from camera where id = ${id}`;
  return row ?? null;
}

export async function getFrame(id: string): Promise<Buffer | null> {
  const [row] = await sql<{ frame_jpeg: Buffer | null }[]>`select frame_jpeg from camera where id = ${id}`;
  return row?.frame_jpeg ?? null;
}

export async function saveCalib(id: string, calib: Calib) {
  await sql`update camera set calib = ${sql.json(calib as unknown as postgres.JSONValue)}, updated_at = now()
            where id = ${id}`;
}

export async function setShotFlag(event: string, match: string, shotId: number, on: boolean, note?: string) {
  if (on)
    await sql`insert into vision_shot_flag (event, match, shot_id, note) values (${event}, ${match}, ${shotId}, ${note ?? null})
              on conflict (event, match, shot_id) do update set note = excluded.note`;
  else await sql`delete from vision_shot_flag where event = ${event} and match = ${match} and shot_id = ${shotId}`;
}
