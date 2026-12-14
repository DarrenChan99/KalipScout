// Practice start screen (spec 013): a small honeycomb that fills one cell at a time and sparkles when all 8 are
// full (a tip), with a bee circling it. Decorative only. Bee motion after ascii-magic-art's bee-flight (MIT),
// drawn fresh in the app palette.
import type { Piece } from "ascii.rest";

const P = ["#4A4A55", "#B5A3FF", "#FFD27A", "#6E6D7A", "#C7B8FF"]; // 0 wax lines, 1 filled cell, 2 bee, 3 trail, 4 sparkle
const HIVE = [" __    __    __ ", "/  \\__/  \\__/  \\", "\\__/  \\__/  \\__/", "/  \\__/  \\__/  \\", "\\__/  \\__/  \\__/"];
const CELLS = [[1, 1], [1, 7], [1, 13], [2, 4], [2, 10], [3, 1], [3, 7], [3, 13]] as const; // [row, col] of each cell's inside
const COLS = 34, ROWS = 8, OX = 9, OY = 1;

export function hive(): Piece {
  const frame = (t: number, env?: { color?: Uint8Array }) => {
    const ch: string[] = new Array(COLS * ROWS).fill(" ");
    const col = env?.color ?? new Uint8Array(COLS * ROWS);
    col.fill(0);
    const put = (x: number, y: number, c: string, k: number) => { if (x >= 0 && x < COLS && y >= 0 && y < ROWS) { ch[y * COLS + x] = c; col[y * COLS + x] = k; } };
    HIVE.forEach((ln, y) => [...ln].forEach((c, x) => c !== " " && put(x + OX, y + OY, c, 0)));
    const step = Math.floor(t / 0.9) % 11, filled = Math.min(8, step);
    CELLS.slice(0, filled).forEach(([y, x]) => { put(x + OX, y + OY, "#", 1); put(x + OX + 1, y + OY, "#", 1); });
    if (step >= 9) CELLS.forEach(([y, x]) => { const c = step === 9 ? "*" : "+"; put(x + OX, y + OY, c, 4); put(x + OX + 1, y + OY, c, 4); });
    const at = (a: number) => [Math.round(17 + 15.5 * Math.cos(a)), Math.round(3.6 + 3.4 * Math.sin(a))];
    for (let i = 5; i >= 1; i--) { const [x, y] = at(t * 1.3 - i * 0.22); if (ch[y * COLS + x] === " ") put(x, y, ".", 3); }
    const a = t * 1.3, [bx, by] = at(a), right = -Math.sin(a) > 0;
    (right ? "8>" : "<8").split("").forEach((c, i) => put(bx + i, by, c, 2));
    let out = "";
    for (let y = 0; y < ROWS; y++) out += (y ? "\n" : "") + ch.slice(y * COLS, (y + 1) * COLS).join("");
    return out;
  };
  return {
    meta: { name: "hive", category: "creatures", note: "a honeycomb filling cell by cell with a bee circling it", cols: COLS, rows: ROWS, fps: 10, palette: P, ground: "#121214", still: 6.5 },
    default: () => frame,
  };
}
