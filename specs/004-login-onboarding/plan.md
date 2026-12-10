# Implementation Plan: Login, onboarding, deep-space ASCII look, and 404 fixes

**Branch**: `004-login-onboarding` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

## Summary

Own Google OAuth + hashed session tokens in Neon, a team/membership model with join codes, `/join` and `/space`
screens, a full-screen ascii.rest deep-space scene on `/login` and in loaders, and nav fixes.

## Technical context

- Next.js 16.5 App Router, `cacheComponents: true`, `proxy.ts` (not middleware). React 19. Tailwind 4 tokens in `web/app/globals.css`.
- DB: `postgres` client (`web/lib/db.ts`), schema in `db/schema.sql`, applied by `web/scripts/migrate.mjs`.
- Tests: `node --test tests/*.test.ts` (native TS stripping: no `@/` alias, explicit `.ts` imports).
- New dependency: `ascii.rest@0.4.0` only.

## Modules

| File | Role |
| --- | --- |
| `web/lib/authcore.ts` | Pure, dependency-free: token gen/hash, expiry, join-code gen/normalize/format, `canKick`/`canSetRole`, `toSyncRole`, id_token claim check, `isCreator`. Tested. |
| `web/lib/auth.ts` | `getSession()`, `requireMember()`, cookie helpers. Uses `lib/db.ts`. |
| `web/proxy.ts` | Cookie-presence gate (FR4). |
| `web/app/api/auth/{google,callback,logout}/route.ts` | OAuth flow. |
| `web/app/api/team/route.ts` | Roster + join/create/kick/role/rotate/rename. |
| `web/app/api/scout/sync/route.ts` | Scoped to `requireMember()`'s team. |
| `web/components/ascii/deepSpace.ts` | Scene piece factory `deepSpace(cols, rows, {compact})`. |
| `web/components/ascii/Ascii.tsx` | Client: sizes cols/rows to the element, mounts via `ascii.rest` `mount()`, rebuilds on resize. |
| `web/components/ascii/Loader.tsx` | Full-screen loader: compact scene, thinking dots, scrambled status words. |
| `web/app/login/page.tsx` | Scene + wordmark decode + glass card + Google button. |
| `web/app/(app)/join/page.tsx` | Code → name → Docking loader (also the post-sign-in warm-up via `?step=dock`). |
| `web/app/(app)/space/page.tsx` | Team screen. |
| `web/app/(app)/events/loading.tsx` | Route loader. |
| `web/app/(app)/teams/page.tsx` | Moved from `(legacy)`, wrapped in Suspense. |

## Risks

- `cacheComponents`: anything awaiting request data needs `<Suspense>`; `/join` and `/space` are client components.
- Production DB: verification runs only against a local Postgres DB (`kscout_auth_test`), never the Neon URL in `.env`.
- Deploying locks everyone out until Google env vars exist → no push without the user's go-ahead.
