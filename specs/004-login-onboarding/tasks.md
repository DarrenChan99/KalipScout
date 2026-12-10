---
description: "Task list for login, onboarding, deep-space ASCII look, and 404 fixes"
---

# Tasks: Login, onboarding, deep-space ASCII look, and 404 fixes

**Input**: `specs/004-login-onboarding/` (spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: `web/tests/auth.test.ts` (spec success criteria). Paths relative to repo root.

## Phase 1: Setup

- [X] T001 Install `ascii.rest@0.4.0` in `web/package.json`
- [X] T002 Schema: `app_user`, `team`, `membership`, `session`, `scout_doc.team_id` + key change in `db/schema.sql`; verify idempotent on local `kscout_auth_test` (run twice)

## Phase 2: Foundation (blocks US1, US3, US5)

- [X] T003 Write failing `web/tests/auth.test.ts` (token hash/expiry, join code format/normalize, canKick/canSetRole, claim check)
- [X] T004 Implement `web/lib/authcore.ts` until T003 passes
- [X] T005 `web/lib/auth.ts`: `getSession()`, `requireMember()`, cookie helpers
- [X] T006 `web/proxy.ts`: cookie-presence gate, auth off without `GOOGLE_CLIENT_ID`; remove `SITE_PASSWORD` from `.env.example`

## Phase 3: US1 Google sign-in + join (P1)

- [X] T007 [US1] `web/app/api/auth/google/route.ts` (state + PKCE cookie, redirect)
- [X] T008 [US1] `web/app/api/auth/callback/route.ts` (exchange, claims, upsert, session, redirect)
- [X] T009 [US1] `web/app/api/auth/logout/route.ts`
- [X] T010 [US1] `web/app/api/team/route.ts` GET + join/create/rename
- [X] T011 [US1] `web/app/(app)/join/page.tsx` (code / create, name, dock loader)
- [X] T012 [US1] `web/app/login/page.tsx` (functional card; scene added in US4)

## Phase 4: US2 No 404 tabs (P1)

- [X] T013 [US2] Move `web/app/(legacy)/teams` → `web/app/(app)/teams` (Suspense-wrapped)
- [X] T014 [US2] `web/components/app/Shell.tsx`: Teams → `/teams`, drop Album, 4-col tab bar, team card from session
- [X] T015 [US2] `web/next.config.ts` redirects `/explore` → `/teams`, `/album` → `/events`

## Phase 5: US3 Team screen (P2)

- [X] T016 [US3] `/api/team` kick/role/rotate ops
- [X] T017 [US3] `web/app/(app)/space/page.tsx` (members, online, kick/promote, code copy/rotate, sign out)

## Phase 6: US4 Deep-space look (P2)

- [X] T018 [US4] `web/components/ascii/deepSpace.ts` scene piece (stars, nebula, black hole, moon, comet, aurora, Blip)
- [X] T019 [US4] `web/components/ascii/Ascii.tsx` (viewport sizing, mount, resize rebuild)
- [X] T020 [US4] `web/components/ascii/Loader.tsx` (words, scramble, dots) + `web/app/(app)/events/loading.tsx`
- [X] T021 [US4] Login page: scene, wordmark decode, glass card; join page uses Loader

## Phase 7: US5 Scouting as + team-scoped sync (P3)

- [X] T022 [US5] `web/app/api/scout/sync/route.ts` scoped to session team
- [X] T023 [US5] `web/scout/lib/sync.ts`: role/roster from `/api/team`, 401 → locked + stop polling, 403 → `/join`
- [X] T024 [US5] `web/scout/views/Scout.tsx` "Scouting as" picker; signed-out card in `web/scout/views/Team.tsx` / EventApp

## Phase 8: Polish & verification

- [X] T025 `npm test`, `npm run typecheck`, `next build`
- [X] T026 Headless Chrome on local DB: login screenshots (t=0, t=5s, reduced motion), every tab non-404, `/space` with test session, kick → 401 → signed-out card, GIF of login + loader
