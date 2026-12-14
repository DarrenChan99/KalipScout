// A 32×32 pixel-art alien in a glass helmet and a purple suit, drawn shape by shape (so it shades and animates)
// rather than as a fixed bitmap. Shown at 2× with hard pixels by AlienShip's "pixel" look.
export type AlienMood = "fly" | "held" | "thrown" | "dizzy" | "grumpy";
export const SIZE = 32;

type RGBA = [number, number, number, number];
const hex = (h: string, a = 255): RGBA => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255, a]; };
const C = {
  line: hex("#160d2e"),
  skin0: hex("#237a45"), skin1: hex("#3fb866"), skin2: hex("#74e391"), skin3: hex("#c4ffcc"),
  eye: hex("#0c0918"), eyeHi: hex("#ffffff"), eyeGlint: hex("#b6a3ff"), white: hex("#f4f1ff"),
  blush: hex("#ff8fb8", 200), mouth: hex("#2a0f2a"), tongue: hex("#ff6f9a"),
  glass: hex("#c7b8ff", 52), rim: hex("#c7b8ff", 150), rimHi: hex("#ffffff", 220),
  suit0: hex("#2e2170"), suit1: hex("#5039b8"), suit2: hex("#7f66f0"), collar: hex("#d9d0ff"), collar0: hex("#9a88e8"),
  badge: hex("#ffd27a"), bulb: hex("#ffd27a"), bulbHi: hex("#fff3c4"), glove: hex("#e9e3ff"),
};

/** Paints one frame. f is a frame counter (≈ 4–8 per second) for blinks, antennae and flailing. */
export function drawAlien(img: ImageData, mood: AlienMood, f: number) {
  const px = img.data, solid = new Uint8Array(SIZE * SIZE); // solid: counts for the outline (glass doesn't)
  px.fill(0);
  const set = (x: number, y: number, c: RGBA, isSolid = true) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    const i = (y * SIZE + x) * 4;
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = c[3];
    solid[y * SIZE + x] = isSolid ? 1 : 0;
  };
  const line = (x0: number, y0: number, x1: number, y1: number, c: RGBA) => {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)));
    for (let i = 0; i <= n; i++) set(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c);
  };
  const flail = mood === "held" || mood === "thrown" || mood === "dizzy";
  const wob = (k: number) => Math.sin((f + k) * (flail ? 1.6 : 0.7));

  // Helmet glass (tint only; the rim goes on last, over everything).
  const DX = 16, DY = 12.5, DR = 11.5;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (Math.hypot(x + 0.5 - DX, y + 0.5 - DY) < DR - 0.9) set(x, y, C.glass, false);

  // Legs and boots, then the suit (a little trapezoid), arms, badge.
  const kick = flail ? (f % 2 ? 1 : -1) : 0;
  for (const [x0, k] of [[12, kick], [18, -kick]] as const) for (let y = 29; y < 32; y++) for (let x = x0; x < x0 + 3; x++) set(x, y + (y === 31 ? 0 : 0) + (k > 0 && y === 31 ? 0 : 0), y === 31 ? C.suit0 : C.suit1);
  for (let y = 24; y <= 29; y++) {
    const hw = 5.5 + (y - 24) * 0.35;
    for (let x = Math.round(16 - hw); x <= Math.round(16 + hw); x++) set(x, y, x < 13 ? C.suit2 : x > 19 ? C.suit0 : C.suit1);
  }
  set(16, 26, C.badge); set(15, 27, C.badge); set(16, 27, C.bulbHi); set(17, 27, C.badge); set(16, 28, C.badge);
  const arm = (side: -1 | 1) => {
    const sx = 16 + side * 6.5, sy = 25;
    const [ex, ey] = mood === "held" ? [16 + side * 9.5, 18 + wob(side) * 1.5] // up, waving
      : flail ? [16 + side * 11, 24 + wob(side * 2) * 2.5]                      // flung out
      : mood === "grumpy" ? [16 + side * 4, 27]                                 // arms crossed-ish
      : [16 + side * 8.5, 28 + (side > 0 ? wob(3) : 0) * 1.2];                  // relaxed, one waves a little
    line(sx, sy, ex, ey, C.suit2); line(sx, sy + 1, ex, ey + 1, C.suit1);
    set(ex, ey, C.glove); set(ex, ey + 1, C.glove);
  };
  arm(-1); arm(1);
  for (let x = 10; x <= 22; x++) { set(x, 23, x < 14 ? C.collar : C.collar0); set(x, 24, C.collar0); } // collar the helmet sits in

  // Head: an egg, wider at the brow, shaded from the upper left.
  const HX = 16, HY = 13.2;
  for (let y = 4; y < 23; y++) for (let x = 6; x < 27; x++) {
    const dy = y + 0.5 - HY, rx = 7.8 - Math.max(0, dy) * 0.36, ry = dy < 0 ? 7.6 : 7.9;
    const nx = (x + 0.5 - HX) / rx, ny = dy / ry, r2 = nx * nx + ny * ny;
    if (r2 >= 1) continue;
    const l = -nx * 0.4 - ny * 0.45 + Math.sqrt(1 - r2) * 0.8;
    set(x, y, l > 1.0 ? C.skin3 : l > 0.62 ? C.skin2 : l > 0.12 ? C.skin1 : C.skin0);
  }
  // Antennae on top, bobbing, with glowing bulbs (kept inside the dome).
  for (const side of [-1, 1] as const) {
    const bx = 16 + side * 5 + wob(side) * 0.8, by = 3.6 + Math.abs(wob(side * 5)) * 0.6;
    line(16 + side * 3, 6.5, bx, by + 1, C.skin1);
    set(bx, by, C.bulb); set(bx + 1, by, C.bulb); set(bx, by - 1, C.bulbHi); set(bx + 1, by - 1, C.bulb);
  }

  // Eyes: big almonds tilted up at the outer corners. Each mood redraws them its own way.
  const blink = mood === "fly" && f % 18 === 0;
  for (const side of [-1, 1] as const) {
    const ex = 16 + side * 3.5, ey = 13.6, a = side * 0.5, ca = Math.cos(a), sa = Math.sin(a);
    const inEye = (x: number, y: number, k = 1) => {
      const dx = x + 0.5 - ex, dy = y + 0.5 - ey, u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
      return { e: (u / (2.9 * k)) ** 2 + (v / (2.1 * k)) ** 2, u, v };
    };
    if (mood === "thrown") { // squeezed shut: > <
      line(ex - side * 1.5, ey - 1.5, ex + side * 0.5, ey, C.eye); line(ex + side * 0.5, ey, ex - side * 1.5, ey + 1.5, C.eye);
      continue;
    }
    if (blink) { line(ex - 2.5, ey + 0.3 - side * 0.6, ex + 2.5, ey + 0.3 + side * 0.6, C.eye); continue; }
    for (let y = 9; y < 19; y++) for (let x = 9; x < 24; x++) {
      const { e, u, v } = inEye(x, y);
      if (e >= 1) continue;
      if (mood === "grumpy") { if (v > -0.4) set(x, y, C.eye); continue; } // heavy lids
      if (mood === "dizzy") { const sp = Math.atan2(v, u) - Math.hypot(u, v) * 1.7 + f * 0.9; set(x, y, Math.sin(sp) > 0 ? C.eye : C.white); continue; }
      if (mood === "held") { set(x, y, e < 0.2 ? C.eye : C.white); continue; } // wide, tiny pupils
      set(x, y, C.eye);
    }
    if (mood === "grumpy") line(ex - side * 2.6, ey - 2.6, ex + side * 2.2, ey - 0.9, C.line); // brow, sloping down to the middle
    if (mood === "fly") { // one big glint, one small purple one
      const gx = ex - 1.2, gy = ey - 1.2;
      set(gx, gy, C.eyeHi); set(gx + 1, gy, C.eyeHi); set(gx, gy + 1, C.eyeHi);
      set(ex + 1.3, ey + 0.8, C.eyeGlint);
    }
  }

  // Mouth and cheeks.
  const M: Record<AlienMood, [number, number][]> = {
    fly: [[14, 18], [15, 19], [16, 19], [17, 19], [18, 18]],
    grumpy: [[14, 19], [15, 18], [16, 18], [17, 18], [18, 19]],
    dizzy: [[13, 19], [14, 18], [15, 19], [16, 18], [17, 19], [18, 18], [19, 19]],
    held: [], thrown: [],
  };
  M[mood].forEach(([x, y]) => set(x, y, C.mouth));
  if (mood === "held" || mood === "thrown") {
    const rx = mood === "thrown" ? 2.1 : 1.3, ry = mood === "thrown" ? 1.9 : 1.5;
    for (let y = 16; y < 22; y++) for (let x = 12; x < 21; x++) {
      const e = ((x + 0.5 - 16) / rx) ** 2 + ((y + 0.5 - 18.8) / ry) ** 2;
      if (e < 1) set(x, y, y >= 19 && mood === "thrown" ? C.tongue : C.mouth);
    }
  }
  if (mood === "fly" || mood === "held") { set(10, 17, C.blush); set(11, 17, C.blush); set(21, 17, C.blush); set(22, 17, C.blush); }

  // Outline: any empty pixel touching something solid.
  const out: number[] = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    if (solid[y * SIZE + x]) continue;
    const nb = (a: number, b: number) => a >= 0 && b >= 0 && a < SIZE && b < SIZE && solid[b * SIZE + a];
    if (nb(x - 1, y) || nb(x + 1, y) || nb(x, y - 1) || nb(x, y + 1)) out.push(x, y);
  }
  for (let i = 0; i < out.length; i += 2) {
    const inDome = Math.hypot(out[i] + 0.5 - DX, out[i + 1] + 0.5 - DY) < DR - 0.9;
    if (!inDome || out[i + 1] > 21) set(out[i], out[i + 1], C.line);
    else set(out[i], out[i + 1], hex("#160d2e", 200));
  }

  // Helmet rim and a curved highlight on the glass.
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const d = Math.hypot(x + 0.5 - DX, y + 0.5 - DY);
    if (d >= DR - 0.9 && d < DR && y < 23) set(x, y, C.rim, false);
    const a = Math.atan2(y + 0.5 - DY, x + 0.5 - DX);
    if (d > DR - 3 && d < DR - 1.9 && a > -2.6 && a < -1.75) set(x, y, C.rimHi, false);
  }
}
