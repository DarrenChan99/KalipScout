import postgres from "postgres";
import type { Calib, MatchData } from "./types";
import type { JobIn, JobStatus, Tap, WorkerRow } from "./jobs";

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
  const [row] = await sql<{ data: MatchData; video_url: string | null; pinned: boolean }[]>`
    select data, video_url, pinned from vision_match where event = ${event} and match = ${match}`;
  if (!row) return null;
  const flagged = await sql<{ shot_id: number; note: string | null }[]>`
    select shot_id, note from vision_shot_flag where event = ${event} and match = ${match}`;
  return { data: row.data, flagged, videoUrl: row.video_url, pinned: row.pinned };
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

// Record-page jobs (005). Team-scoped: team null = auth-off laptop mode. `kscout worker` moves the worker-side states.

export type JobMatch = {
  match: string; start_s: number; teams: number[]; status: "pending" | "done" | "failed"; error: string | null;
  has_frame: boolean; taps: Tap[] | null;
};
export type Job = {
  id: string; source: "youtube" | "upload"; url: string | null; event: string; camera: string; status: JobStatus;
  error: string | null; worker_at: string | null; status_at: string; created_at: string; matches: JobMatch[];
  stage?: string | null; progress?: number | null;
};
export type JobDetail = Job & {
  calibrated: boolean; calib: Calib | null; width: number | null; height: number | null;
  worker: WorkerRow | null; ahead: number; // jobs (any team) waiting for the worker that were created before this one
};

const matchesOf = (full: boolean) => full
  ? sql`coalesce((select json_agg(json_build_object('match', m.match, 'start_s', m.start_s, 'teams', m.teams,
          'status', m.status, 'error', m.error, 'has_frame', m.assign_jpeg is not null, 'taps', m.taps) order by m.start_s)
        from vision_job_match m where m.job_id = j.id), '[]') as matches`
  : sql`coalesce((select json_agg(json_build_object('match', m.match, 'status', m.status) order by m.start_s)
        from vision_job_match m where m.job_id = j.id), '[]') as matches`;

export async function listJobs(team: string | null) {
  return sql<Job[]>`
    select j.id, j.source, j.event, j.status, j.error, j.worker_at, j.status_at, j.created_at, ${matchesOf(false)}
    from vision_job j where j.team_id is not distinct from ${team} order by j.created_at desc limit 20`;
}

export async function getJob(team: string | null, id: string) {
  const [row] = await sql<JobDetail[]>`
    select j.*, ${matchesOf(true)}, c.calib is not null as calibrated, c.calib, c.width, c.height,
      (select json_build_object('seen_at', w.seen_at, 'job_id', w.job_id, 'poll_s', w.poll_s) from vision_worker w) as worker,
      (select count(*)::int from vision_job o where o.created_at < j.created_at
         and (o.status = 'queued' or (o.status = 'processing' and o.worker_at is null))) as ahead
    from vision_job j left join camera c on c.id = j.camera
    where j.id = ${id} and j.team_id is not distinct from ${team}`;
  return row ?? null;
}

export async function createJob(team: string | null, user: string | null, job: JobIn) {
  const id = crypto.randomUUID();
  await sql.begin(async (tx) => {
    await tx`insert into vision_job (id, team_id, created_by, source, url, event, camera, status)
             values (${id}, ${team}, ${user}, ${job.source}, ${job.url}, ${job.event}, ${"job-" + id.slice(0, 8)},
                     ${job.source === "upload" ? "uploading" : "queued"})`;
    for (const m of job.matches)
      await tx`insert into vision_job_match (job_id, match, start_s, teams) values (${id}, ${m.match}, ${m.start_s}, ${m.teams})`;
  });
  return id;
}

/** First of these PRACTICE names already used by a session or a job, else null (a second video would overwrite it). */
export async function practiceTaken(names: string[]) {
  const [row] = await sql<{ match: string }[]>`
    select match from vision_match where event = 'PRACTICE' and match = any(${names})
    union all
    select m.match from vision_job_match m join vision_job j on j.id = m.job_id where j.event = 'PRACTICE' and m.match = any(${names})
    limit 1`;
  return row?.match ?? null;
}

export async function getJobFrame(team: string | null, id: string, match: string) {
  const [row] = await sql<{ assign_jpeg: Buffer | null }[]>`
    select m.assign_jpeg from vision_job_match m join vision_job j on j.id = m.job_id
    where j.id = ${id} and m.match = ${match} and j.team_id is not distinct from ${team}`;
  return row?.assign_jpeg ?? null;
}

/** Status-guarded updates: each returns false when the job isn't in the state the action needs. */
export async function markUploaded(team: string | null, id: string, url: string) {
  const r = await sql`update vision_job set url = ${url}, status = 'queued', status_at = now(), stage = null, progress = null
    where id = ${id} and team_id is not distinct from ${team} and status = 'uploading'`;
  return r.count === 1;
}

export async function setTaps(team: string | null, id: string, match: string, taps: Tap[]) {
  const r = await sql`update vision_job_match m set taps = ${sql.json(taps as unknown as postgres.JSONValue)}
    from vision_job j where j.id = m.job_id and j.id = ${id} and m.match = ${match}
      and j.team_id is not distinct from ${team} and j.status = 'needs-input' and m.status = 'pending'`;
  return r.count === 1;
}

export async function startJob(team: string | null, id: string) {
  const r = await sql`update vision_job j set status = 'processing', status_at = now(), worker_at = null, stage = null, progress = null
    where j.id = ${id} and j.team_id is not distinct from ${team} and j.status = 'needs-input'
      and exists (select 1 from camera c where c.id = j.camera and c.calib is not null)
      and not exists (select 1 from vision_job_match m where m.job_id = j.id and m.status = 'pending' and m.taps is null)`;
  return r.count === 1;
}

export async function retryJob(team: string | null, id: string) {
  return sql.begin(async (tx) => {
    const r = await tx`update vision_job set status = 'queued', status_at = now(), error = null, worker_at = null, stage = null, progress = null
      where id = ${id} and team_id is not distinct from ${team} and status = 'failed'`;
    if (r.count !== 1) return false;
    await tx`update vision_job_match set status = 'pending', error = null, taps = null where job_id = ${id} and status <> 'done'`;
    return true;
  });
}

export async function setPinned(event: string, match: string, pinned: boolean) {
  const r = await sql`update vision_match set pinned = ${pinned} where event = ${event} and match = ${match}`;
  return r.count === 1;
}

// Deletes (Record page, Match Review, team page). Blob URLs come back so the route can del() them;
// a del() that fails leaves an orphan the worker's sweep removes (kscout/worker.py sweep_uploads).

/** Same rule as canDeleteJob (lib/jobs.ts), in SQL so a worker claim racing the delete wins. */
export async function deleteJob(team: string | null, id: string) {
  return sql.begin(async (tx) => {
    const [j] = await tx<{ camera: string; source: string; url: string | null }[]>`
      delete from vision_job where id = ${id} and team_id is not distinct from ${team}
        and (status not in ('fetching', 'processing')
             or greatest(coalesce(worker_at, 'epoch'), status_at) < now() - interval '2 minutes')
      returning camera, source, url`;
    if (!j) return null;
    await tx`delete from camera where id = ${j.camera}`;
    return { upload: j.source === "upload" ? j.url : null };
  });
}

/** All vision output for one match: stats for every team, shot flags, and the 480p video. */
export async function deleteMatch(event: string, match: string) {
  return sql.begin(async (tx) => {
    await tx`delete from vision_shot_flag where event = ${event} and match = ${match}`;
    await tx`delete from vision_robot_match where event = ${event} and match = ${match}`;
    const [m] = await tx<{ video_url: string | null }[]>`
      delete from vision_match where event = ${event} and match = ${match} returning video_url`;
    return m ? { video: m.video_url } : null;
  });
}

/** Drops just the video (stats stay). Returns the blob URL that was there, or null. */
export async function dropVideo(event: string, match: string) {
  const [m] = await sql<{ video_url: string | null }[]>`
    update vision_match n set video_url = null from vision_match o
    where n.event = o.event and n.match = o.match and n.event = ${event} and n.match = ${match}
    returning o.video_url`;
  return m ? m.video_url : undefined;
}

/** A team's per-match stats: one match (event + match) or all of them. Match Review data is untouched. */
export async function clearTeam(team: number, event?: string, match?: string) {
  const r = event && match
    ? await sql`delete from vision_robot_match where team = ${team} and event = ${event} and match = ${match}`
    : await sql`delete from vision_robot_match where team = ${team}`;
  return r.count;
}
