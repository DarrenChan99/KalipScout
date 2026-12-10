# Quickstart: checking 009 works

Run from the repo root unless noted.

1. **Refit and backtest**
   `uv run --no-project web/scripts/awards_fit.py 2026`
   **Expect:**
   - A log loss line per σ₀, and the chosen σ₀ (0.75 on today's data).
   - Any-award AUC ≥ 0.75.
   - Calibration bins within 10 points.
   - The contender check line.
   - `selfcheck ok`.

2. **Unit tests**: `cd web && npm test`.
   **Expect:** all pass, including parity (odds and JSR), what-if equals exact enumeration, no marks equals plain,
   impossible marks, and 008's existing tests.

3. **Types and build**: `cd web && npm run typecheck && npx next build`. Use `next build`, not `npm run build`,
   which runs a database migration.

4. **In the browser** (`npm run dev`, port 3100), open `/events/2025/USCANOSJQ2/awards`.
   - Rows show JSR ± sd, any award, Inspire, and leans. Each award card lists its contenders.
   - **Desktop:** right-click a row, choose "Won Think". The bar shows "What-if: 1 award marked · Reset", that team
     shows as the winner, and the other numbers change at once. The ⋯ button appears on hover and opens the same
     menu by keyboard.
   - **Phone (390px):** long-press a row and the menu opens. There's no sideways scroll.
   - **Reset** brings back the original numbers, and so does a reload.
