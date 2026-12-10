// "A · Deep space": one composed ascii.rest piece, sized to the viewport. Back to front: aurora, nebula,
// parallax stars + shooting stars, moon, coloured black hole, comet, Blip. A frame is a pure function of t,
// so the reduced-motion still (meta.still) is just another moment. Rendered by ascii.rest's mount() on a canvas.
import { fbm, hash, noise2, smoothstep, twinkle, worley } from "ascii.rest/kit";
import type { Piece } from "ascii.rest";

// Palette indices. Kept dim: the scene sits behind UI, ground = --color-canvas.
const P = [
  "#2a2838", "#4a4760", "#8d89a3", "#cfccdb", // 0-3 stars: dim → bright (text-label/body tokens)
  "#171127", "#21173d", "#2c1f52",            // 4-6 nebula violet
  "#0c2226", "#11343a",                       // 7-8 nebula teal
  "#fff0a0", "#ffd84a", "#ffb52e", "#ff8f1f", "#ec6a12", "#a8430c", "#4a1e06", // 9-15 disk: yellow → orange → ember black
  "#fff3d1", "#ffe08a",                       // 16-17 photon ring
  "#1c1b26", "#363447", "#5f5c75", "#a29ebb", // 18-21 moon: shadow → lit
  "#c9f6ff", "#5ad1e6",                       // 22-23 comet
  "#2fa36b", "#3dd68c", "#5be3d1",            // 24-26 aurora (--color-good family)
  "#c99ad8", "#8d64a6", "#ecd0f2", "#241329", // 27-30 blob: body, shadow, highlight, face
] as const;
const GROUND = "#0B0B10";
const TAU = Math.PI * 2;
const DISK = " .:-=+*%#@";
const MOON = " .:-=+*#";

const JELLY = ".:-=+*#%@"; // blob shading, edge → core

export type Perch = { x0: number; x1: number; y: number }; // a ledge in cells: Blip can sit on its top edge
export type SceneOptions = { compact?: boolean; perch?: () => Perch | null };

export function deepSpace(cols: number, rows: number, o: SceneOptions = {}): Piece {
  const { compact = false, perch } = o;
  const short = Math.min(cols, rows * 2);
  // Black hole and moon placement, in cells. Distances use y*2 so circles stay round (cells are 1:2).
  const bh = compact ? { x: cols / 2, y: rows * 0.42, r: short * 0.13 } : { x: cols * 0.76, y: rows * 0.34, r: short * 0.1 };
  const moon = compact ? null : { x: cols * 0.15, y: rows * 0.74, r: short * 0.075 };
  const floorY = compact ? Math.min(rows - 6, Math.round(bh.y + bh.r * 1.6) + 1) : rows - 6; // blob's top row on the floor

  const frame = (t: number, env?: { color?: Uint8Array }) => {
    const ch = new Array<string>(cols * rows).fill(" ");
    const col = env?.color ?? new Uint8Array(cols * rows);
    col.fill(0);
    const put = (x: number, y: number, c: string, k: number) => {
      x = Math.round(x); y = Math.round(y);
      if (x >= 0 && y >= 0 && x < cols && y < rows) { ch[y * cols + x] = c; col[y * cols + x] = k; }
    };

    // Nebula on a half-res grid (x2 cols, x2 rows): two octaves, drifting.
    const hw = Math.ceil(cols / 2), hh = Math.ceil(rows / 2);
    const neb = new Float32Array(hw * hh), hue = new Float32Array(hw * hh);
    for (let y = 0; y < hh; y++)
      for (let x = 0; x < hw; x++) {
        neb[y * hw + x] = fbm(x / 18 + t * 0.012, y / 7 - t * 0.004, { octaves: 2, seed: 3 });
        hue[y * hw + x] = noise2(x / 30 - t * 0.006, y / 12, 11);
      }

    // Aurora: a 5 s shimmer along the top edge, every ~25 s.
    const ap = (t + 8) % 25, aur = ap < 5 ? Math.sin((ap / 5) * Math.PI) : 0;
    const aRows = rows * 0.2;

    for (let y = 0; y < rows; y++)
      for (let x = 0; x < cols; x++) {
        const i = y * cols + x;
        // Nebula haze
        const n = neb[(y >> 1) * hw + (x >> 1)] + (hash(x, y, 77) - 0.5) * 0.08; // jitter hides the half-res grid
        if (n > 0.62 && hash(x, y, 78) < 0.75) {
          const k = n > 0.74 ? 2 : n > 0.67 ? 1 : 0;
          ch[i] = ".·:"[k];
          col[i] = hue[(y >> 1) * hw + (x >> 1)] > 0.55 ? 7 + Math.min(k, 1) : 4 + k;
        }
        // Aurora curtains
        if (aur > 0 && y < aRows) {
          const v = noise2(x / 9 + t * 0.35, t * 0.15, 5) * aur * (1 - y / aRows);
          if (v > 0.32) { ch[i] = v > 0.5 ? "|" : v > 0.4 ? "!" : ":"; col[i] = v > 0.5 ? 26 : v > 0.4 ? 25 : 24; }
        }
        // Stars, three parallax layers drifting left at different speeds.
        for (let L = 2; L >= 0; L--) {
          const sx = Math.floor(x + t * [0.25, 0.6, 1.3][L]);
          if (hash(sx, y, L + 1) < [0.018, 0.008, 0.003][L]) {
            const b = twinkle(t, sx * 977 + y * 31 + L, { period: 6, min: 0.25 }) * (0.5 + L * 0.25);
            ch[i] = b > 0.8 ? "*" : b > 0.55 ? "+" : b > 0.35 ? "·" : ".";
            col[i] = b > 0.8 ? 3 : b > 0.5 ? 2 : b > 0.3 ? 1 : 0;
            break;
          }
        }
      }

    // Shooting star: one 1.1 s streak every ~7 s.
    {
      const k = Math.floor(t / 7), p = (t - k * 7) / 1.1;
      if (p < 1 && !compact) {
        const x0 = hash(k, 1) * cols * 0.8 + cols * 0.2, y0 = hash(k, 2) * rows * 0.4;
        for (let j = 0; j < 9; j++) {
          const q = p - j * 0.035;
          if (q < 0) break;
          put(x0 - q * cols * 0.3, y0 + q * rows * 0.25, j === 0 ? "*" : j < 3 ? "-" : ".", j === 0 ? 3 : j < 4 ? 2 : 1);
        }
      }
    }

    // Moon: lit sphere, slow terminator, worley craters.
    if (moon) {
      const lx = Math.cos(t * 0.06), lz = Math.sin(t * 0.06) * 0.6 + 0.5, ly = -0.35;
      const ll = Math.hypot(lx, ly, lz);
      for (let y = Math.floor(moon.y - moon.r / 2 - 1); y <= moon.y + moon.r / 2 + 1; y++)
        for (let x = Math.floor(moon.x - moon.r - 1); x <= moon.x + moon.r + 1; x++) {
          const nx = (x - moon.x) / moon.r, ny = ((y - moon.y) * 2) / moon.r, d = nx * nx + ny * ny;
          if (d > 1) continue;
          const nz = Math.sqrt(1 - d);
          let s = (nx * lx + ny * ly + nz * lz) / ll;
          const w = worley(nx * 2.4 + 7, ny * 2.4 + 3, { seed: 9 });
          if (w < 0.22) s -= 0.25 * (1 - w / 0.22);
          s = Math.max(0, s);
          const k = Math.min(MOON.length - 1, Math.floor(s * MOON.length));
          put(x, y, k === 0 ? (d > 0.85 ? "." : " ") : MOON[k], s > 0.75 ? 21 : s > 0.45 ? 20 : s > 0.15 ? 19 : 18);
        }
    }

    // Black hole: dark core, tilted accretion disk turning (faster inside), lensed glow over the top, pulsing photon ring.
    {
      const { x: cx, y: cy, r: R } = bh, tilt = 0.3, outer = R * 2.7, pulse = 0.5 + 0.5 * Math.sin(t * 1.8);
      for (let y = Math.floor(cy - outer / 2 - 1); y <= cy + outer / 2 + 1; y++)
        for (let x = Math.floor(cx - outer - 1); x <= cx + outer + 1; x++) {
          const dx = x - cx, dy = (y - cy) * 2, r = Math.hypot(dx, dy);
          const v = dy / tilt, rd = Math.hypot(dx, v); // radius in the disk's plane
          let I = 0, k = 9, c = "";
          if (rd < outer * 0.9 || r < R * 1.6) put(x, y, " ", 0);
          if (rd > R * 1.15 && rd < outer) {
            const spin = Math.atan2(v, dx) - t * 0.5 * Math.pow(R / rd, 1.5) * 3;
            const n = fbm(Math.cos(spin) * 2.2 + rd * 0.05, Math.sin(spin) * 2.2, { octaves: 2, seed: 1 });
            const fall = smoothstep(outer, R * 1.4, rd) * smoothstep(R * 1.1, R * 1.4, rd);
            I = fall * (0.35 + 0.9 * n * n);
            const heat = Math.min(1, Math.max(0, (rd - R * 1.15) / (outer - R * 1.15) + 0.12 * Math.sin(spin + t)));
            k = 9 + Math.round(heat * 6);
            if (dy < 0 && r < R) I = 0; // far side of the disk hides behind the core
          }
          // Lensed light from the far side, bent up over the hole.
          if (dy < 0 && r > R * 1.08 && r < R * 1.6) {
            const a = Math.atan2(dy, dx), n = fbm(Math.cos(a - t * 0.4) * 2, Math.sin(a - t * 0.4) * 2, { octaves: 2, seed: 4 });
            const L = (0.3 + 0.7 * n) * smoothstep(R * 1.6, R * 1.12, r) * 0.85;
            if (L > I) { I = L; k = 11 + Math.round((r - R) / (R * 0.6) * 3); }
          }
          // Photon ring.
          if (r >= R * 0.94 && r < R * 1.08 && (dy < 0 || Math.abs(v) > R * 1.15)) {
            c = pulse > 0.5 ? "o" : "·"; k = pulse > 0.7 ? 16 : 17; I = 1;
          }
          if (r < R * 0.94 && !(dy > 0 && rd > R * 1.15 && I > 0.2)) { put(x, y, " ", 0); continue; } // core
          if (I > 0.18) put(x, y, c || DISK[Math.min(DISK.length - 1, Math.floor(I * DISK.length))], k);
        }
    }

    // Comet: every ~20 s, a 4 s pass with a long tail.
    {
      const k = Math.floor(t / 20), p = (t - k * 20 - 3) / 4;
      if (p > 0 && p < 1) {
        const y0 = (0.1 + hash(k, 5) * 0.3) * rows, hx = cols * (1.1 - p * 1.3), hy = y0 + p * rows * 0.18;
        for (let j = 26; j >= 0; j--) {
          const tx = hx + j * 1.1, ty = hy - j * 0.15 + Math.sin(j * 0.6 + t * 3) * 0.3;
          put(tx, ty, j === 0 ? "@" : j < 3 ? "=" : j < 9 ? "-" : j < 17 ? "~" : ".", j < 2 ? 22 : 23);
        }
      }
    }

    // Blob: bounces with gravity, squashes on landing, blinks; wanders, and on the login page hops onto the card.
    {
      const P_ = 1.05, H = compact ? 3 : 4;
      const floorX = (tt: number) => {
        const span = compact ? cols * 0.3 : cols * 0.3;
        const base = compact ? cols / 2 : cols * 0.3;
        return base + Math.sin(tt * 0.21) * span + Math.sin(tt * 0.53) * 3 - 3;
      };
      let x = floorX(t), ground = floorY, lift = 0;
      const ledge = perch?.();
      const cyc = 18, ct = t % cyc;
      if (ledge && ledge.y > 8 && ct > 10) {
        const px = (ledge.x0 + ledge.x1) / 2 - 3 + Math.sin(t * 0.7) * Math.min(6, (ledge.x1 - ledge.x0) / 4);
        const py = ledge.y - 5; // sprite bottom row sits on the card's top edge
        const up = Math.min(1, (ct - 10) / 1.2), down = Math.max(0, (ct - 16.8) / 1.2);
        if (down > 0) { // jump back down
          const fx = floorX(t - ct + cyc);
          x = px + (fx - px) * down; ground = py + (floorY - py) * down; lift = Math.sin(down * Math.PI) * 6;
        } else if (up < 1) { // big hop up
          const fx = floorX(t - ct + 10);
          x = fx + (px - fx) * up; ground = floorY + (py - floorY) * up; lift = Math.sin(up * Math.PI) * (6 + Math.max(0, floorY - py) * 0.2);
        } else { x = px; ground = py; }
      }
      const u = (t % P_) / P_, bounce = H * 4 * u * (1 - u);
      // Ditto-ish: a wide, flat, melty lilac blob (~19×6 cells) with a spread base, a nub on each side,
      // a softly lumpy top, two tiny dark eyes set wide and a long thin smile. Squashes on landing,
      // stretches in the air. Bottom row stays on the ground.
      const sq = lift > 0 ? -0.2 : Math.max(0, 1 - Math.min(u, 1 - u) / 0.12) * 0.35 - 0.15 * (bounce / H);
      const hw = 8.5 * (1 + 0.3 * sq), hh = 5.6 * (1 - 0.3 * sq);
      const cx = x + 3, yb = Math.round(ground + 4 - (lift > 0 ? lift : bounce));
      for (let y = yb - Math.ceil(hh); y <= yb; y++)
        for (let gx = Math.floor(cx - hw * 1.6); gx <= cx + hw * 1.6; gx++) {
          const ny = (yb + 0.5 - y) / hh, nx = (gx - cx) / hw;
          const flare = 1 + 0.35 * (1 - ny) ** 3;                                   // base melts outward
          const d = (nx / flare) ** 2 + (ny * 1.05) ** 2;
          const nub = 0.22 * Math.exp(-(((ny - 0.38) / 0.13) ** 2)) * smoothstep(0.6, 0.95, Math.abs(nx)); // side "arms"
          const lump = 0.07 * Math.sin(nx * 5.2 + 0.6) * smoothstep(0.55, 1, ny);   // uneven top
          const wob = 0.05 * Math.sin(Math.atan2(ny, nx) * 3 + t * 2.2) + 0.03 * Math.sin(ny * 7 - t * 3);
          if (d > 1 + nub + lump + wob) continue;
          const lit = Math.min(0.999, Math.max(0, 0.9 - d * 0.45 + 0.2 * (ny - 0.4) - 0.08 * nx));
          put(gx, y, JELLY[Math.floor(lit * JELLY.length)], lit > 0.78 ? 29 : lit > 0.3 ? 27 : 28);
        }
      const blinking = lift <= 0 && (t % 3.7) < 0.18, ey = yb - Math.round(hh * 0.6), ex = Math.round(hw * 0.36);
      for (const s of [-1, 1]) put(cx + s * ex, ey, blinking ? "-" : "•", 30);
      [..."'-.____.-'"].forEach((c, i) => put(cx - 5 + i, ey + 1, c, 30));
    }

    let out = "";
    for (let y = 0; y < rows; y++) out += ch.slice(y * cols, y * cols + cols).join("") + (y < rows - 1 ? "\n" : "");
    return out;
  };

  return {
    meta: { name: "deep space", category: "space", note: "stars, nebula, a black hole, a moon and a blob", cols, rows, fps: 15, palette: P, ground: GROUND, still: 2.2 },
    default: () => frame,
  };
}
