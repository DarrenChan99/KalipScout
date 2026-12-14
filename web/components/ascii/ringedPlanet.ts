// Practice start screen (spec 013): the home page's deep-space look, with a purple ringed planet in place of the
// black hole and the match clock set into the scene below it. Two layers share one cell grid:
//  - ringedPlanet(): an ascii.rest piece for the sky (nebula, parallax stars that dodge the cursor, shooting
//    stars, click ripples);
//  - paintPixels(): the planet, its ring and the clock as real square pixels on a canvas laid over it (glyph
//    blocks leave seams between rows, so solid shapes are drawn with fillRect instead).
// Both read `live`, kept current by the caller: the planet stays put while its day side turns toward the
// cursor, stars dodge the cursor, and clicks send a ripple across sky and planet alike.
import { fbm, hash, noise2, twinkle } from "ascii.rest/kit";
import type { Piece } from "ascii.rest";

const P = [
  "#2e2342", "#563f80", "#9a76d1", "#dcc8ff",             // 0-3 stars
  "#171127", "#21173d", "#2c1f52",                        // 4-6 nebula
  "#211a3a", "#2f2356", "#4a3888", "#7259c4", "#a18cf0", "#d4c8ff", "#f4efff", // 7-13 planet: night → day
  "#3a2d63", "#6b55b8", "#b6a3ff", "#e9b8ff",             // 14-17 ring: dim → bright, pink glint
  "#c7b8ff", "#5d5880", "#2a2640",                        // 18-20 clock: lit, track on, track off
  "#8e7cd9",                                              // 21 ripple
  "#c9f6ff",                                              // 22 shooting star head
] as const;
const GROUND = "#0B0B10";
// 3×5 digits; each font pixel is two columns by one row (a square on the 1:2 cell grid).
const FONT: Record<string, string[]> = {
  "0": ["###", "# #", "# #", "# #", "###"], "1": ["## ", " # ", " # ", " # ", "###"], "2": ["###", "  #", "###", "#  ", "###"],
  "3": ["###", "  #", " ##", "  #", "###"], "4": ["# #", "# #", "###", "  #", "  #"], "5": ["###", "#  ", "###", "  #", "###"],
  "6": ["###", "#  ", "###", "# #", "###"], "7": ["###", "  #", "  #", " # ", " # "], "8": ["###", "# #", "###", "# #", "###"],
  "9": ["###", "# #", "###", "  #", "###"], ":": [" ", "#", " ", "#", " "],
};
const BAYER = [0, 0.5, 0.75, 0.25];

/** What the caller keeps current: the clock, the match shape for its track, the cursor (in cells) and clicks. */
export interface SceneLive {
  clock: string;               // "2:30"
  span: [number, number] | null; // match seconds the run covers (null: stopwatch)
  changed: number;             // performance.now() when clock last changed (digits scramble briefly)
  px: number | null; py: number | null;
  ripples: { x: number; y: number; at: number }[];
}

// Where things sit (in cells), and how the cursor bends the view.
function layout(cols: number, rows: number) {
  const clockTop = rows - 8; // the clock takes the bottom 8 rows; the planet and its ring fit above
  const R = Math.max(5, Math.min(cols * 0.21, (clockTop - 3) * 1.05, 18)); // radius in columns (rows count double)
  return { clockTop, R, cy0: Math.max(R / 2 + 1.5, clockTop * 0.5) };
}
function view(cols: number, rows: number, live: SceneLive) {
  const { clockTop, R, cy0 } = layout(cols, rows);
  const has = live.px != null && live.py != null;
  const mx = has ? live.px! : cols / 2, my = has ? live.py! : rows * 0.3;
  const ux = Math.max(-1, Math.min(1, (mx - cols / 2) / (cols / 2))), uy = Math.max(-1, Math.min(1, (my - cy0) / rows));
  const tilt = -0.14; // fixed: the planet stays put; only its light follows the cursor
  const lx = 0.35 + ux * 0.75, ly = -0.45 + uy * 0.5, lz = 0.75;
  return { clockTop, R, cy0, has, mx, my, ux, uy, cx: cols / 2, cy: cy0,
    lx, ly, lz, ll: Math.hypot(lx, ly, lz), ca: Math.cos(tilt), sa: Math.sin(tilt), K: 0.36 };
}

/** The sky: an ascii.rest piece. */
export function ringedPlanet(cols: number, rows: number, live: SceneLive): Piece {
  const stars = Array.from({ length: Math.round(cols * rows * 0.022) }, (_, i) => ({
    x: hash(i, 1) * cols, y: hash(i, 2) * rows, L: Math.floor(hash(i, 3) * 3), s: i,
  }));
  const frame = (t: number, env?: { color?: Uint8Array }) => {
    const now = performance.now();
    const ch = new Array<string>(cols * rows).fill(" ");
    const col = env?.color ?? new Uint8Array(cols * rows);
    col.fill(0);
    const put = (x: number, y: number, c: string, k: number) => {
      x = Math.round(x); y = Math.round(y);
      if (x >= 0 && y >= 0 && x < cols && y < rows) { ch[y * cols + x] = c; col[y * cols + x] = k; }
    };
    const v = view(cols, rows, live);

    // Nebula haze, sparse.
    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const n = fbm(x / 22 + t * 0.01, y / 8 - t * 0.004, { octaves: 2, seed: 7 });
        if (n > 0.66 && hash(x, y, 10) < 0.16) put(x, y, n > 0.76 ? "·" : ".", n > 0.76 ? 6 : 5);
      }

    // Stars: three parallax layers drifting left; near the cursor they're pushed out of the way.
    for (const s of stars) {
      let x = (((s.x - t * [0.2, 0.5, 1.1][s.L] - v.ux * (s.L + 1) * 0.8) % cols) + cols) % cols, y = s.y - v.uy * (s.L + 1) * 0.4;
      if (v.has) {
        const dx = x - v.mx, dy = (y - v.my) * 2, d = Math.hypot(dx, dy), R0 = 9;
        if (d < R0 && d > 0.01) { const push = (R0 - d) * 0.7; x += (dx / d) * push; y += ((dy / d) * push) / 2; }
      }
      const b = twinkle(t, s.s * 131, { period: 5, min: 0.25 }) * (0.55 + s.L * 0.22);
      put(x, y, b > 0.8 ? "*" : b > 0.55 ? "+" : b > 0.35 ? "·" : ".", b > 0.8 ? 3 : b > 0.5 ? 2 : b > 0.3 ? 1 : 0);
    }

    // Shooting star: a 1 s streak every ~8 s (it passes behind the planet).
    { const k = Math.floor(t / 8), p = t - k * 8;
      if (p < 1) { const x0 = cols * (0.3 + hash(k, 4) * 0.7), y0 = v.clockTop * hash(k, 5) * 0.5;
        for (let j = 0; j < 8; j++) { const q = p - j * 0.04; if (q < 0) break; put(x0 - q * cols * 0.35, y0 + q * rows * 0.2, j ? (j < 3 ? "-" : ".") : "*", j ? (j < 3 ? 2 : 1) : 22); } } }

    // Click ripples: dots where the sky is empty, a lift where there's a star.
    live.ripples = live.ripples.filter((r) => now - r.at < 1400);
    for (const rp of live.ripples) {
      const age = (now - rp.at) / 1000, rad = age * 26, fade = 1 - age / 1.4;
      for (let a = 0; a < Math.PI * 2; a += 1 / Math.max(6, rad)) {
        const x = Math.round(rp.x + Math.cos(a) * rad), y = Math.round(rp.y + (Math.sin(a) * rad) / 2);
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        const i = y * cols + x;
        if (ch[i] === " ") { if (hash(x, y, Math.floor(rad)) < fade) put(x, y, fade > 0.6 ? "•" : "·", 21); }
        else col[i] = Math.min(3, col[i] + 2);
      }
    }

    let out = "";
    for (let y = 0; y < rows; y++) out += ch.slice(y * cols, y * cols + cols).join("") + (y < rows - 1 ? "\n" : "");
    return out;
  };
  return {
    meta: { name: "ringed planet sky", category: "space", note: "stars and haze behind the ringed planet", cols, rows, fps: 24, palette: P, ground: GROUND, still: 3.4 },
    default: () => frame,
  };
}

/** Planet, ring and clock as square pixels. ctx is in CSS px; `cell` is the width of one column in CSS px. */
export function paintPixels(ctx: CanvasRenderingContext2D, cols: number, rows: number, cell: number, live: SceneLive, t: number) {
  const now = performance.now();
  const v = view(cols, rows, live);
  const { R, cx, cy, lx, ly, lz, ll, ca, sa, K } = v;
  ctx.clearRect(0, 0, cols * cell, rows * cell * 2);
  const rip = live.ripples.map((r) => ({ x: r.x, y: r.y, rad: ((now - r.at) / 1000) * 26 })); // same rings as the sky

  // Planet + ring: one pixel is half a column wide and a quarter row tall (square, 2× the cell grid).
  const p = cell / 2, outer = R * 2.15;
  const i0 = Math.max(0, Math.floor((cx - outer - 1) * 2)), i1 = Math.min(cols * 2, Math.ceil((cx + outer + 1) * 2));
  const j0 = Math.max(0, Math.floor((cy - outer * 0.6) * 4)), j1 = Math.min((v.clockTop - 1) * 4, Math.ceil((cy + outer * 0.6) * 4));
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const x = (i + 0.5) / 2, yy = (j + 0.5) / 4;
      const nx = (x - cx) / R, ny = ((yy - cy) * 2) / R, d2 = nx * nx + ny * ny;
      const u = nx * ca + ny * sa, w = -nx * sa + ny * ca, rho = Math.hypot(u, w / K), near = w > 0;
      const onRing = rho > 1.3 && rho < 2.1 && !(rho > 1.66 && rho < 1.75); // Cassini-style gap
      const ringK = rho < 1.45 ? 14 : rho < 1.66 ? 16 : rho < 1.95 ? 15 : 14;
      let k = -1;
      if (d2 < 1 && !(onRing && near)) {
        const nz = Math.sqrt(1 - d2);
        const dif = Math.max(0, (nx * lx + ny * ly + nz * lz) / ll);
        const lon = Math.atan2(nx, nz) + t * 0.25;
        const band = Math.sin(ny * 8 + 1.6 * noise2(lon * 1.2, ny * 2.2, 3)); // drifting cloud bands
        const storm = Math.hypot(((lon % 6.283) + 6.283) % 6.283 - 2.2, (ny - 0.35) * 1.6) < 0.22 ? 0.16 : 0;
        const val = Math.max(0, Math.min(1, dif * 1.05 + band * 0.07 + storm - (d2 > 0.93 ? 0.08 : 0)));
        k = 7 + Math.max(0, Math.min(6, Math.floor(val * 6 + BAYER[(i & 1) + 2 * (j & 1)] - 0.4)));
      } else if (onRing) {
        // Lit on the side facing the light; the planet's shadow falls across the far half.
        const shadow = !near && nx * lx + ny * ly < 0 && Math.abs(nx * ly - ny * lx) / Math.hypot(lx, ly) < 1;
        const glint = Math.abs(Math.atan2(ny, nx) - Math.atan2(ly, lx)) < 0.3 && rho > 1.45 && rho < 1.66;
        k = shadow ? 14 : glint ? 17 : ringK;
      }
      if (k < 0) continue;
      for (const r of rip) if (Math.abs(Math.hypot(x - r.x, (yy - r.y) * 2) - r.rad) < 1.1) { k = Math.min(k >= 14 ? 17 : 13, k + 2); break; }
      ctx.fillStyle = P[k];
      ctx.fillRect(i * p, j * p, p + 0.4, p + 0.4); // a hair of overlap so no seams show between pixels
    }

  // Match clock: big digits (scrambling for a moment after a change), colon blinking, the match's shape below.
  const s = live.clock, scr = now - live.changed < 380, top = v.clockTop;
  const w = [...s].reduce((a, c) => a + (c === ":" ? 2 : 6) + 2, -2);
  const fp = cell * 2, gap = Math.max(1, cell * 0.14); // one font pixel is 2 cols × 1 row; a fine grid between
  let x = Math.round((cols - w) / 2);
  for (const c of s) {
    const g = FONT[c] ?? FONT["0"];
    const blink = c === ":" && Math.floor(t * 1.2) % 2 === 1;
    for (let r = 0; r < 5; r++) for (let q = 0; q < g[r].length; q++) {
      if (g[r][q] !== "#") continue;
      const noisy = scr && hash(x + q, r, Math.floor(now / 50)) < 0.55;
      ctx.globalAlpha = noisy ? 0.25 + hash(q, r, Math.floor(now / 40)) * 0.5 : 1;
      ctx.fillStyle = blink ? P[19] : P[18];
      ctx.fillRect((x + q * 2) * cell + gap / 2, (top + r) * cell * 2 + gap / 2, fp - gap, fp - gap);
    }
    x += (c === ":" ? 2 : 6) + 2;
  }
  ctx.globalAlpha = 1;
  // Track: the whole 2:38 match (auto | transition | teleop), the part this run covers lit; a stopwatch runs dots.
  const tw = Math.max(w + 8, 24), tx0 = Math.round((cols - tw) / 2), ty = (top + 6.5) * cell * 2;
  for (let n = 0; n < tw; n++) {
    const m = (n / (tw - 1)) * 158, inGap = m > 30 && m < 38;
    if (live.span) {
      if (inGap) continue;
      const on = m >= live.span[0] && m <= live.span[1];
      ctx.fillStyle = on ? P[18] : P[20];
      ctx.fillRect((tx0 + n) * cell, ty - (on ? 1.5 : 1), cell + 0.4, on ? 3 : 2);
    } else if ((Math.floor(n - t * 6) % 4 + 4) % 4 === 0) {
      ctx.fillStyle = P[19];
      ctx.fillRect((tx0 + n) * cell + cell / 2 - 1.5, ty - 1.5, 3, 3);
    }
  }
}
