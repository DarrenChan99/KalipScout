// Makes an ASCII background go bold around the cursor. The canvas draws every cell in one font weight, so
// "bold" here is a heavier glyph (. → •, - → ━, + → ╋) in a brighter copy of the cell's colour. The bright
// copies are appended to the piece's palette (index + n), so the piece itself doesn't change.
// The pointer is tracked on the window: the backgrounds sit behind the page with pointer-events: none.
import type { Piece } from "ascii.rest";

const RADIUS = 7; // cells across (rows count double: cells are twice as tall as wide)
const HEAVY: Record<string, string> = {
  ".": "•", "·": "•", "'": "\"", "`": "\"", ",": ";", ":": "▪", "-": "━", "~": "≈", "=": "≡", "+": "╋", "*": "✱",
  "o": "●", "O": "●", "/": "╱", "\\": "╲", "|": "┃",
};

let px = -1e4, py = -1e4, seen = 0;
let listening = false;
function listen() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  const at = (e: PointerEvent) => { px = e.clientX; py = e.clientY; seen = performance.now(); };
  addEventListener("pointermove", at, { passive: true });
  addEventListener("pointerdown", at, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { px = py = -1e4; });
}

/** Mixes a #rrggbb colour toward white by k (0..1) after lifting it by `lift`. */
function brighten(hex: string, k = 0.08, lift = 1.35) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(Math.min(255, v * lift) * (1 - k) + 255 * k);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Wraps a canvas piece drawn into `el` so cells near the cursor turn bold. */
export function hoverBold(piece: Piece, el: HTMLElement): Piece {
  listen();
  const pal = piece.meta.palette ?? [];
  const n = pal.length;
  if (!n || n * 2 > 64) return piece; // needs room for a bright copy of every colour
  const { cols, rows } = piece.meta;
  return {
    meta: { ...piece.meta, palette: [...pal, ...pal.map((c) => brighten(c))] },
    default: (o) => {
      const inner = piece.default(o);
      return (t, env) => {
        const out = inner(t, env);
        const col = env?.color;
        if (!col || px < -1e3 || performance.now() - seen > 4000) return out; // no cursor, or it's been still a while
        const r = el.getBoundingClientRect();
        if (!r.width || px < r.left - 40 || px > r.right + 40 || py < r.top - 40 || py > r.bottom + 40) return out;
        const cw = r.width / cols, chh = r.height / rows;
        const cx = (px - r.left) / cw, cy = (py - r.top) / chh;
        const lines = out.split("\n");
        const y0 = Math.max(0, Math.floor(cy - RADIUS / 2)), y1 = Math.min(rows - 1, Math.ceil(cy + RADIUS / 2));
        const x0 = Math.max(0, Math.floor(cx - RADIUS)), x1 = Math.min(cols - 1, Math.ceil(cx + RADIUS));
        for (let y = y0; y <= y1; y++) {
          const line = lines[y];
          if (!line) continue;
          const chars = [...line];
          let changed = false;
          for (let x = x0; x <= x1; x++) {
            const d = Math.hypot(x + 0.5 - cx, (y + 0.5 - cy) * 2) / RADIUS;
            if (d > 1) continue;
            const c = chars[x];
            if (!c || c === " ") continue;
            const i = y * cols + x;
            if (col[i] < n) col[i] += n; // brighter copy of its colour
            // Heaviest at the middle; toward the edge only the colour lifts, so the bold area has a soft rim.
            if (d < 0.75 && HEAVY[c]) { chars[x] = HEAVY[c]; changed = true; }
          }
          if (changed) lines[y] = chars.join("");
        }
        return lines.join("\n");
      };
    },
  };
}
