# Implementation Plan: Practice scouting with volleys, cycles and tips

**Branch**: `013-practice-cycles` | **Date**: 2026-12-13 | **Spec**: [spec.md](spec.md)

## Summary

A new team-only Practice area under the Team tab: a live tapping screen (start settings, countdown, match-track audio,
stacked MADE/MISSED, auto/manual tips, run menu, effects), a run page (shot timeline + pace compare) and a run list
(report table). Runs are a new `practice` kind of the existing scouting entry, so they ride the existing local-first
team sync with no server or schema change. All maths lives in one pure, tested module that vision can reuse later.

## Technical Context

**Language/Version**: TypeScript 5 (Next.js 16 app router, React 19)
**Primary Dependencies**: existing only: `ascii.rest` (ASCII hive piece), Tailwind tokens from `web/app/globals.css`
**Storage**: device localStorage via `web/scout/lib/store.ts`, synced to `scout_doc` (kind `entry`) by `web/scout/lib/sync.ts`
**Testing**: `node --test tests/*.test.ts` (pure modules, no imports); `npm run typecheck`
**Target Platform**: phone browsers (iOS Safari, Android Chrome) and laptop browsers; dark theme only
**Project Type**: web app (`web/`)
**Performance Goals**: tap → visual feedback on the same frame; clock re-renders only when the shown second changes
**Constraints**: offline-capable at the practice field; entry JSON ≤ 50 KB (sync route limit); no new dependencies;
pushing a branch deploys a Vercel preview against the production DB (no migration here, so no risk)
**Scale/Scope**: one team, tens of runs a week, ≤ ~400 taps a run

## Constitution Check

The constitution file is the unfilled template, so the gates are the repo's working rules:

- Reuse before writing (store, sync, `Scramble`, ascii.rest mount, game timing constants): **pass**.
- Pure logic tested with `node --test`, like `web/lib/truth.ts`: **pass** (`web/scout/lib/practice.ts`).
- Practice never touches event/team stats (spec 010 FR-4 precedent): **pass**, FR-8 + a guard in `summarize()`.
- No schema change on a branch that deploys against prod: **pass**.

Re-checked after Phase 1: still passes; no new tables, endpoints or dependencies.

## Project Structure

### Documentation (this feature)

```text
specs/013-practice-cycles/
├── spec.md  plan.md  research.md  data-model.md  quickstart.md  tasks.md
└── contracts/practice-entry.md  contracts/ui.md
```

### Source Code

```text
web/scout/lib/practice.ts        # pure: types, timing per match type, derive(), stats(), streak(), drivers()
web/scout/lib/store.ts           # + PracticeEntry in Entry, isEntry accepts it, summarize() skips non-match
web/practice/                    # client-only views (loaded with ssr:false), scoped stylesheet .pr
├── practice.css
├── Live.tsx                     # start screen, countdown, pad, run menu, saved screen (US1, US4, US5)
├── Charts.tsx                   # ShotTimeline, PaceChart, ShotStrip (SVG, ResizeObserver)
├── RunPage.tsx                  # run page: finding, KPIs, timeline, Compare tab, rename/delete (US2)
├── List.tsx                     # Practice list: report table / cards, filters (US3)
├── audio.ts                     # match track control (seek, play, pause) + wake lock
└── useTeamSync.ts               # start team sync on these pages
web/components/ascii/hive.ts     # ASCII hive + bee piece (decorative, US5)
web/app/(app)/space/practice/page.tsx, new/page.tsx, [id]/page.tsx
web/app/(app)/space/page.tsx     # + Practice card
web/scout/views/ScoutStart.tsx   # + Practice shortcut
web/public/sounds/match.mp3      # the team's match track
web/tests/practice.test.ts
```

**Structure Decision**: a `web/practice/` folder beside `web/scout/`, mirroring how the scout views are mounted
(client-only, scoped CSS), so the practice look ports straight from the approved drafts without touching other pages.

## Complexity Tracking

None.
