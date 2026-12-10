// Quiet backgrounds, one per part of the app. No subject, nothing to look at: slow texture that moves
// like weather, in the deep-space palette, dim enough that tables and numbers always win.
// (Ideas from ascii-magic-art's cloud-drift, nebula-drift and flow-field; drawn fresh for this app.)
//   haze   – events list: violet nebula haze turning very slowly, a few faint stars (the login sky, without the subjects)
//   clouds – an event: layers of dim cloud blowing across, far layers slower than near ones
//   flow   – teams: a faint field of streamlines, slowly turning
//   mist   – record: low fog bands drifting sideways
//   aurora – team space: soft curtains of green and violet light along the top
import { fbm, hash, noise2 } from "ascii.rest/kit";
import type { Piece } from "ascii.rest";

export type Ambient = "haze" | "clouds" | "flow" | "mist" | "aurora";

const P = [
  "#17132a", "#201a36", "#2b2246", "#372b58", "#45366c", // 0-4 violet, darkest → lightest
  "#112027", "#183039", "#20414a",                       // 5-7 teal
  "#2e2342", "#563f80", "#9a76d1",                       // 8-10 stars
  "#122b20", "#19402e", "#22583e",                       // 11-13 aurora green
] as const;
const GROUND = "#0B0B10";
const SHADE = " .:-=+";

type Draw = (x: number, y: number, t: number) => [string, number] | null;

// fbm/noise2 sit around 0.5 (90% of values under ~0.78), so each scene picks an edge that leaves
// most of the screen empty, and shades from the edge up: lighter glyph + colour as density rises.
const ramp = (n: number, edge: number, top = 0.85) => Math.max(0, Math.min(0.999, (n - edge) / (top - edge)));

function scene(kind: Ambient, cols: number, rows: number): Draw {
  switch (kind) {
    case "haze":
      return (x, y, t) => {
        const n = fbm(x / 34 + t * 0.008, y / 12 - t * 0.003, { octaves: 3, seed: 5 });
        if (n > 0.64) {
          const v = ramp(n, 0.64);
          const teal = noise2(x / 50 - t * 0.004, y / 18, 9) > 0.6;
          return [SHADE[1 + Math.floor(v * 4)], teal ? 5 + Math.floor(v * 3) : Math.floor(v * 4)];
        }
        const s = hash(x, y, 31);
        if (s > 0.997) return [s > 0.9993 ? "+" : "·", 8 + (Math.sin(t * (0.4 + s) + s * 90) > 0.6 ? 1 : 0)];
        return null;
      };
    case "clouds":
      return (x, y, t) => {
        // Three banks, near over far. Each blows right at its own speed and is stretched wide and flat.
        for (let l = 2; l >= 0; l--) {
          const sp = 0.5 + l * 0.6, sc = 1 + l * 0.4;
          const n = fbm((x - t * sp) / (26 * sc), y / (10 * sc) + l * 9.7, { octaves: 3, seed: 20 + l });
          const edge = 0.75 - l * 0.012;
          if (n > edge) {
            const v = ramp(n, edge, 0.88);
            return [SHADE[1 + Math.floor(v * (3 + (l >> 1)))], Math.min(4, Math.floor(v * 2) + l)];
          }
        }
        return null;
      };
    case "flow":
      return (x, y, t) => {
        if ((x + y * 3) % 3) return null; // sparse grid, so it reads as texture rather than lines
        const lit = fbm(x / 24 - t * 0.04, y / 9, { octaves: 2, seed: 8 });
        if (lit < 0.55) return null;
        const a = noise2(x / 40, y / 16 + t * 0.015, 7) * Math.PI * 4 + t * 0.04;
        const k = Math.round((((a % Math.PI) + Math.PI) % Math.PI) / (Math.PI / 4)) % 4;
        return [["─", "╲", "│", "╱"][k], Math.min(3, Math.floor(ramp(lit, 0.55, 0.8) * 4))];
      };
    case "mist":
      return (x, y, t) => {
        // Low fog bands sliding left, thicker toward the bottom of the screen.
        const n = fbm((x + t * 1.6) / 46, y / 3.5, { octaves: 3, seed: 14 }) + (y / rows - 0.5) * 0.18;
        if (n < 0.66) return null;
        const v = ramp(n, 0.66, 0.92);
        return [SHADE[1 + Math.floor(v * 4)], 5 + Math.floor(v * 3)];
      };
    case "aurora":
      return (x, y, t) => {
        const top = rows * 0.5;
        if (y > top) { const s = hash(x, y, 41); return s > 0.998 ? ["·", 8] : null; }
        const wave = noise2(x / 26 + t * 0.025, t * 0.04, 3);
        const curtain = Math.abs(y / top - (0.15 + wave * 0.6));
        const strand = noise2(x / 2.5 + t * 0.12, 0, 6);
        const v = (1 - curtain * 3.2) * (0.4 + strand * 0.8);
        if (v < 0.4) return null;
        const k = Math.min(2, Math.floor((v - 0.4) * 4));
        return [k > 1 ? "|" : k ? ":" : ".", noise2(x / 70, t * 0.01, 2) > 0.45 ? 11 + k : 2 + k];
      };
  }
}

export function ambient(kind: Ambient, cols: number, rows: number): Piece {
  const draw = scene(kind, cols, rows);
  const frame = (t: number, env?: { color?: Uint8Array }) => {
    const col = env?.color ?? new Uint8Array(cols * rows);
    let out = "";
    for (let y = 0; y < rows; y++) {
      let line = "";
      for (let x = 0; x < cols; x++) {
        const c = draw(x, y, t);
        if (c) { line += c[0]; col[y * cols + x] = c[1]; } else { line += " "; col[y * cols + x] = 0; }
      }
      out += y ? "\n" + line : line;
    }
    return out;
  };
  return {
    meta: { name: kind, category: "generative", note: `quiet ${kind} background`, cols, rows, fps: 10, palette: P, ground: GROUND, still: 30 },
    default: () => frame,
  };
}
