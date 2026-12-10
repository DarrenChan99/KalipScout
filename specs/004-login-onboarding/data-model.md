# Data model: 004-login-onboarding

All in `db/schema.sql` (idempotent, applied by `web/scripts/migrate.mjs` before `next build`).

```sql
app_user(id uuid pk default gen_random_uuid(), google_sub text unique not null, email text not null,
         name text, picture text, created_at, last_seen_at)
team(id uuid pk, name text not null, ftc_number int, join_code text unique not null, created_by uuid → app_user, created_at)
membership(team_id → team on delete cascade, user_id → app_user on delete cascade,
           role text check in ('owner','admin','member'), display_name text not null, joined_at,
           primary key (team_id, user_id))
session(token_hash text pk, user_id → app_user on delete cascade, team_id uuid null → team on delete cascade,
        expires_at timestamptz not null, last_seen_at)
scout_doc + team_id uuid null → team
```

## scout_doc key change

- Old PK `(kind, id)`: board/pick ids are per event, so two teams at one event would overwrite each other.
- New: `team_id` column, then a unique index `scout_doc_team_key on (team_id, kind, id) nulls not distinct`
  (Postgres 15+; Neon is 16/17), and the old PK is dropped in a `do $$ … $$` block only if it exists.
- Upserts use `on conflict (team_id, kind, id)`.
- Backfill: orphan rows (`team_id is null`) are claimed by the first team created (`POST /api/team` create),
  not at migrate time (no team exists then).
- Auth-off mode (no `GOOGLE_CLIENT_ID`): sync uses `team_id is null`, exactly the pre-auth behavior.

## Session lifecycle

- Created at callback with `team_id` = the user's only/first membership (null if none). Join/create sets it.
- `getSession()`: one join query (session → user → membership on session.team_id); `expires_at > now()`.
  `last_seen_at` on session and user updated at most once a minute.
- Kick: `delete from membership …; delete from session where user_id = $u and team_id = $t`.
- Logout: delete the session row, clear cookie.
- "Online" = `last_seen_at` within 5 minutes.
