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
