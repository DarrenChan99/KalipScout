# Contract: practice UI

## Routes (Team tab is highlighted for all)
- `/space/practice`: run list (US3). Empty state links to New run.
- `/space/practice/new`: live screen (US1, US4, US5). After Stop, "See breakdown" links to the run page.
- `/space/practice/[id]`: run page (US2); unknown id → "Run not found" with a link back.

## Live screen keys (laptop; ignored while typing in an input)
| key | action |
|---|---|
| ↑ or M | made |
| ↓ or X | missed |
| T | tip |
| Z or ⌘Z / Ctrl+Z | undo last tap |
| Space | pause / resume |

## Entry points
- Team page (`/space`): a Practice card with the latest run and "New run".
- Scout start screen: a "Practice" shortcut to `/space/practice/new`.
