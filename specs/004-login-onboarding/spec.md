# Spec: Login, onboarding, deep-space ASCII look, and 404 fixes

**Branch**: `004-login-onboarding` · **Date**: 2026-12-09 · **Status**: Approved (plan reviewed in chat)

## Goal

Replace the shared Basic Auth popup with a real sign-in (Google + team join code), give the team a
roster screen with kick/promote, give login and loading a polished deep-space ASCII look with an
original mascot (Blip), and stop three nav tabs from 404ing. Works for BIOBUZZ now; the data model
supports any number of teams.

## Background

- Only gate today: `web/proxy.ts` Basic Auth with one `SITE_PASSWORD`. No identity.
- Scouts type a free-text name (`web/scout/views/Scout.tsx`); everyone is `role: 'lead'` (`web/scout/lib/sync.ts`).
- Nav (`web/components/app/Shell.tsx`): Teams → `/explore`, Album → `/album`, Team → `/space` all 404.

## Decisions (made with the user)

1. **Admission**: Google sign-in, then a team join code. Team creator = owner; owner promotes admins;
   owner/admins kick members and rotate the code.
2. **Devices**: signed-in member is the default scout; one-tap "scouting as…" switch to another member on shared tablets.
3. **Auth build**: own Google OAuth (no library). Random session tokens, stored hashed in Neon, httpOnly cookie, 90-day expiry.
   Kick deletes the membership and the session rows, so it bites on the next request.
4. **Visuals**: `ascii.rest` kit, "A · Deep space" scene, original mascot Blip.
5. **After sign-in**: full-screen "Docking…" loader while FIRST data warms. No warp jump.
6. **Loader words**: Crafting… Building… Plotting trajectories… Calibrating thrusters… Aligning orbits… Scanning the field… Pulling FIRST data… Docking…
7. **404s**: Teams → `/teams` (moved into the app shell), Album hidden, Team → new `/space`.
8. **Team creation** gated by the `TEAM_CREATORS` env var (comma-separated emails).
9. **Auth off** when `GOOGLE_CLIENT_ID` is unset (local scouting-laptop mode keeps working, open).

## User stories

- **US1 (P1) Google sign-in + join with code.** A new person opens the site, signs in with Google,
  enters the team code (or creates the team if allowed), says what teammates should call them, and lands on `/events`.
  A returning member goes straight to `/events`.
- **US2 (P1) No 404 tabs.** Every nav tab (sidebar and mobile bar) opens a real page; `/explore` and `/album` redirect.
- **US3 (P2) Team screen.** `/space` lists members with avatar, role, online / last seen; owner/admins can kick and
  promote/demote; the join code shows with copy and regenerate; sign out.
- **US4 (P2) Deep-space look.** `/login` is a full-screen animated scene (starfield, nebula, colored black hole, moon,
  comets, aurora, Blip) behind a glass card; full-screen loaders with Blip and cycling status words.
  Reduced motion gets one still frame.
- **US5 (P3) Scouting as + team-scoped sync.** Scout name defaults to the signed-in member, switchable to any member;
  sync is scoped to the session's team; kicked/expired devices see "You've been signed out".

## Requirements

- FR1: `/api/auth/google` redirects to Google with `state` + PKCE (S256) in a short-lived httpOnly SameSite=Lax cookie.
- FR2: `/api/auth/callback` checks state, exchanges the code, validates id_token claims (`aud`, `iss`, `exp`,
  `email_verified`), upserts the user, creates a session, redirects to `/join` (no membership) or the warm-up loader.
- FR3: Session cookie `ks_session`: 32 random bytes base64url; DB stores SHA-256 hex; httpOnly, SameSite=Lax, Secure on https, 90 days.
- FR4: `proxy.ts` checks cookie presence only: pages without it → `/login`, `/api/*` without it → 401.
  Allowed through: `/login`, `/api/auth/*`, static files. Auth fully off when `GOOGLE_CLIENT_ID` is unset.
- FR5: Join codes: 8 chars from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, shown as `XXXX-XXXX`; input normalized (uppercase, strip spaces/dashes).
- FR6: Role rules: owner/admin can kick; admin may kick only members; nobody kicks the owner; only owner promotes/demotes.
- FR7: Kick deletes membership + that user's sessions for the team. Their next API call is 401.
- FR8: `scout_doc` gets `team_id`; primary key `(team_id, kind, id)`; sync reads/writes only the session's team.
  Orphan rows (null team) are claimed by the first team created.
- FR9: Sync 401 → `'locked'` status, polling stops, pending queue kept; UI shows "You've been signed out" → `/login`.
  403 (signed in, no team) → `/join`.
- FR10: Members map to sync role `'scout'`; owner/admin map to `'lead'`.

## Non-goals

- No auth library, no email/password, no Album page (hidden until real runs exist), no light theme for the scene.

## Success criteria

- `node --test` covers token hash/expiry, join-code format/normalization, and kick/promote role rules.
- `tsc` and `next build` pass.
- Headless Chrome: `/login` renders and moves (t=0 vs t=5s), reduced-motion still, every nav tab is non-404,
  `/space` with a test session lists members, kick deletes sessions, kicked device gets 401 and the signed-out card.
- No push/merge until the user sets the Google OAuth env vars on Vercel.
