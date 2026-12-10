-- Kalipso Scout vision tables (Neon Postgres). Idempotent: safe to re-run.

-- One row per camera position. The web Calibration screen reads the frame and writes calib.
create table if not exists camera (
  id          text primary key,
  frame_jpeg  bytea,
  width       int,
  height      int,
  calib       jsonb,
  updated_at  timestamptz not null default now()
);

-- Full match output (out/<event>/<match>.json), source for Match Review.
create table if not exists vision_match (
  event       text not null,
  match       text not null,
  camera      text,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (event, match)
);

-- Per team per match: what the existing app and the Team screen query.
create table if not exists vision_robot_match (
  event            text not null,
  match            text not null,
  team             int  not null,
  alliance         text not null check (alliance in ('red', 'blue')),
  slot             text not null,
  leave            boolean,
  auto_park        boolean,
  teleop_park      boolean,
  launched_pollen  int not null default 0,
  launched_nectar  int not null default 0,
  scored_pollen    int not null default 0,
  scored_nectar    int not null default 0,
  auto_launched    int not null default 0,
  auto_scored      int not null default 0,
  tips_alliance_auto   int not null default 0,
  tips_alliance_teleop int not null default 0,
  tracked_pct      real,
  auto_path        jsonb,
  updated_at       timestamptz not null default now(),
  primary key (event, match, team)
);
-- Estimated points from scored balls (kscout/game.py POINTS). Added after launch: alter keeps re-runs idempotent.
alter table vision_robot_match add column if not exists est_points real;
create index if not exists vision_robot_match_team on vision_robot_match (team);

-- "This shot is wrong" from Match Review: review queue + training data for the next model.
create table if not exists vision_shot_flag (
  event       text not null,
  match       text not null,
  shot_id     int  not null,
  note        text,
  created_at  timestamptz not null default now(),
  primary key (event, match, shot_id)
);

-- Scouting sync (web /api/scout/sync): match/pit entries, per-event boards (assignments, video) and picklists.
-- Newest `at` (client ms) wins per (kind, id); `seq` is the server-side cursor devices poll from.
create table if not exists scout_doc (
  kind  text   not null check (kind in ('entry', 'board', 'pick')),
  id    text   not null,
  at    bigint not null,
  data  jsonb  not null,
  seq   bigserial,
  primary key (kind, id)
);
create index if not exists scout_doc_seq on scout_doc (seq);

-- Sign-in (web lib/auth.ts): Google accounts, teams joined by code, and hashed session tokens.
create table if not exists app_user (
  id            uuid primary key default gen_random_uuid(),
  google_sub    text not null unique,
  email         text not null,
  name          text,
  picture       text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create table if not exists team (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  ftc_number  int,
  join_code   text not null unique,
  created_by  uuid references app_user (id) on delete set null,
  created_at  timestamptz not null default now()
);
create table if not exists membership (
  team_id       uuid not null references team (id) on delete cascade,
  user_id       uuid not null references app_user (id) on delete cascade,
  role          text not null check (role in ('owner', 'admin', 'lead', 'member')),
  display_name  text not null,
  joined_at     timestamptz not null default now(),
  primary key (team_id, user_id)
);
-- token_hash = sha256 hex of the cookie value; the raw token is never stored.
create table if not exists session (
  token_hash    text primary key,
  user_id       uuid not null references app_user (id) on delete cascade,
  team_id       uuid references team (id) on delete cascade,
  expires_at    timestamptz not null,
  last_seen_at  timestamptz not null default now()
);
create index if not exists session_by_user on session (user_id);

-- Scouting docs belong to a team. Null team = auth-off mode (scouting laptop) and pre-auth rows,
-- which the first team created claims. Board/pick ids are per event, so the key includes the team.
alter table scout_doc add column if not exists team_id uuid references team (id) on delete cascade;
create unique index if not exists scout_doc_team_key on scout_doc (team_id, kind, id) nulls not distinct;
do $$ begin
  if exists (select 1 from pg_constraint where conname = 'scout_doc_pkey') then
    alter table scout_doc drop constraint scout_doc_pkey;
  end if;
end $$;

-- Analyze video (005): Record page jobs. The browser creates them; `kscout worker` on the Mac claims and runs them.
create table if not exists vision_job (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid references team (id) on delete cascade,   -- null = auth-off laptop mode
  created_by  uuid references app_user (id) on delete set null,
  source      text not null check (source in ('youtube', 'upload')),
  url         text,                                          -- YouTube URL, or the blob URL once uploaded
  event       text not null,
  camera      text not null,                                 -- 'job-<id8>', a row in camera
  status      text not null default 'queued' check (status in
                ('uploading', 'queued', 'fetching', 'needs-input', 'processing', 'done', 'failed')),
  error       text,
  worker_at   timestamptz,                                   -- heartbeat while fetching/processing
  status_at   timestamptz not null default now(),            -- last status change (offline detection)
  created_at  timestamptz not null default now()
);
create index if not exists vision_job_team on vision_job (team_id, created_at desc);
create table if not exists vision_job_match (
  job_id       uuid not null references vision_job (id) on delete cascade,
  match        text not null check (match ~ '^[A-Za-z0-9-]{1,16}$'),
  start_s      real not null check (start_s >= 0),           -- AUTO start in the source
  teams        int[] not null check (cardinality(teams) = 4), -- R1,R2,B1,B2; 0 = no robot
  assign_jpeg  bytea,                                        -- t=0 frame for tapping; nulled once processed
  taps         jsonb,                                        -- [{slot, x, y}] in frame pixels
  status       text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  error        text,
  primary key (job_id, match)
);
-- What the worker is doing right now (US5): step text + 0-1 progress (null = indeterminate), cleared on status change.
alter table vision_job add column if not exists stage text;
alter table vision_job add column if not exists progress real;
-- One row: when the Mac worker last polled/beat, and the job it's on. Lets the job page say offline / busy / on it.
create table if not exists vision_worker (
  id      int primary key default 1 check (id = 1),
  seen_at timestamptz not null default now(),
  job_id  uuid
);
alter table vision_worker add column if not exists poll_s int not null default 5; -- seconds until its next poll (idle backoff)
-- 480p copy in Blob for Match Review. Only the worker writes it (never `sync`), so prune can't be undone by a re-sync.
alter table vision_match add column if not exists video_url text;
alter table vision_match add column if not exists pinned boolean not null default false;

-- Lead scouts (role 'lead'): run assignments and the video plan without admin powers. Widen the role check on
-- databases made before it existed; a fresh one already has it from create table above.
do $$ declare c record; begin
  for c in select conname from pg_constraint
           where conrelid = 'membership'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) like '%role%' and pg_get_constraintdef(oid) not like '%lead%' loop
    execute format('alter table membership drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'membership'::regclass and contype = 'c'
                 and pg_get_constraintdef(oid) like '%lead%') then
    alter table membership add constraint membership_role_check check (role in ('owner', 'admin', 'lead', 'member'));
  end if;
end $$;

-- Runs (010): every processing of a video is kept. vision_match is the session (one video): name, notes, and the run
-- it shows (data is a copy of that run's data, so older readers keep working). processed_at dedupes re-syncs of one output.
create table if not exists vision_run (
  id           uuid primary key default gen_random_uuid(),
  event        text not null,
  match        text not null,
  processed_at text not null,
  model        text,
  data         jsonb not null,
  name         text,
  comment      text,
  created_at   timestamptz not null default now(),
  unique (event, match, processed_at)
);
alter table vision_match add column if not exists name text;
alter table vision_match add column if not exists notes text;
alter table vision_match add column if not exists run_id uuid;
alter table vision_job add column if not exists rerun boolean not null default false; -- re-process: no download, no video upload
-- Matches from before runs: one run each, keyed exactly as kscout/db.py sync keys new ones.
insert into vision_run (event, match, processed_at, model, data, created_at)
  select event, match, coalesce(data->>'processed_at', updated_at::text), data->>'model', data, updated_at
  from vision_match where run_id is null
  on conflict (event, match, processed_at) do nothing;
update vision_match m set run_id = r.id from vision_run r
  where m.run_id is null and r.event = m.event and r.match = m.match
    and r.processed_at = coalesce(m.data->>'processed_at', m.updated_at::text);
-- Shot flags are per run (shot ids are array indexes, so they only mean something within one run).
alter table vision_shot_flag add column if not exists run_id uuid;
update vision_shot_flag f set run_id = m.run_id from vision_match m
  where f.run_id is null and m.event = f.event and m.match = f.match;
delete from vision_shot_flag where run_id is null; -- flags of matches that no longer exist
alter table vision_shot_flag alter column run_id set not null;
do $$ begin
  if exists (select 1 from pg_constraint where conrelid = 'vision_shot_flag'::regclass and contype = 'p'
             and pg_get_constraintdef(oid) not like '%run_id%') then
    alter table vision_shot_flag drop constraint vision_shot_flag_pkey;
    alter table vision_shot_flag add primary key (run_id, shot_id);
  end if;
end $$;

-- Ground truth (010): a person's taps of each shot on a video (match time), to score every run against.
create table if not exists vision_truth (
  id          bigserial primary key,
  event       text not null,
  match       text not null,
  t           real not null,
  kind        text not null check (kind in ('scored', 'missed')),
  slot        text check (slot in ('R1', 'R2', 'B1', 'B2')),
  created_by  uuid references app_user (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists vision_truth_match on vision_truth (event, match);
