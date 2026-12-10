# Quickstart: validate 003-scout-merge

Prereqs: `web/.env.local` has `FTC_API_USER` / `FTC_API_KEY` (plus the existing app env).

```bash
cd web
npm test                      # includes tests/strength.test.ts
npx tsc --noEmit
npx next build && npx next start -p 3123
```

| Check | Expect |
|-------|--------|
| `curl localhost:3123/api/first?kind=stats&season=2025` (logged in) | `s` values have 4 numbers |
| `curl localhost:3123/api/norcal` | about 20 events, most with `teams` filled |
| Events page, region "California: NorCal" | upcoming qualifiers without a FIRST team list show teams with "registered on NorCal FTC" |
| Event preview for an upcoming NorCal event | "Teams going" sorted by strength; teams with no 2026 results show `proj.` with a 2025/2024 basis in the tooltip |
| `grep -rn "FTCScout" web/scout` | no user-facing strings |
| Browser console | no errors |
