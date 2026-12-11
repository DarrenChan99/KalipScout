"use client";
// Ringed ASCII planet with a 2-row satellite (spec 012 FR-8), ported from the design boards' planet(t).
// Five <pre> layers so each shade gets its own colour: planet dark/mid/light (+ ring, stars), satellite body, gold panels.
// Ticks at 80ms only while on screen and the tab is visible; one still frame under reduced motion.
import { useEffect, useRef, useState } from "react";

const W = 72, H = 26, CX = W / 2 - 0.5, CY = H / 2 - 0.5, RX = 12.5, RY = RX * 0.6;
const L = (() => { const l = [-0.55, 0.45, 0.7], n = Math.hypot(...l); return l.map((v) => v / n); })();
const AL = -0.16, CA = Math.cos(AL), SA = Math.sin(AL), K = 0.27;
const STARS = [[3, 3], [66, 4], [9, 22], [62, 21], [50, 1], [16, 6], [69, 13], [27, 24]];
const SHADES = ".,-~:;=!*#$@";

export function planet(t: number): string[] {
  const lum = new Array<number>(W * H).fill(-1);
  STARS.forEach(([c, r], j) => { if (Math.sin(t * 2 + j * 1.7) > -0.3) lum[r * W + c] = 1; });
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const x = (c - CX) / RX, y = (r - CY) / RY, d2 = x * x + y * y;
    const u = x * CA + y * SA, v = -x * SA + y * CA, rho = Math.sqrt(u * u + (v / K) ** 2);
    const onRing = rho > 1.3 && rho < 2.05, ring = onRing ? (rho < 1.7 ? 200 : 201) : -1;
    if (d2 < 1) {
      const z = Math.sqrt(1 - d2), dif = Math.max(0, x * L[0] - y * L[1] + z * L[2]);
      const lon = Math.atan2(x, z) + t, band = Math.sin(y * 6.5 + 0.7 * Math.sin(lon * 2));
      const pl = Math.max(0, Math.min(11, Math.floor(dif * 10 + band * 1.2 + 1.2)));
      lum[r * W + c] = onRing && v > 0 ? ring : pl;
    } else if (onRing) lum[r * W + c] = ring;
  }
  // Satellite: wide when side-on, antenna blinks, hidden while behind the planet.
  const ph = t * 0.9, front = Math.sin(ph) > 0;
  const sc = Math.round(CX + 2.45 * Math.cos(ph) * RX), sr = Math.round(CY + (0.75 * Math.sin(ph) - 0.3 * Math.cos(ph)) * RY);
  const wide = Math.abs(Math.sin(ph)) > 0.45;
  let top = wide ? "   _|_   " : "  _|_  ";
  const body = wide ? "##=[o]=##" : "#=[o]=#";
  if (Math.sin(t * 9) > 0.2) top = top.replace("|", "'");
  const behind = !front && ((sc - CX) / RX) ** 2 + ((sr - CY) / RY) ** 2 < 1.4;
  if (!behind) ([[sr - 1, top], [sr, body]] as const).forEach(([row, str]) => {
    if (row < 0 || row >= H) return;
    const c0 = sc - (str.length >> 1);
    for (let q = 0; q < str.length; q++) {
      const cc = c0 + q;
      if (str[q] !== " " && cc >= 0 && cc < W) lum[row * W + cc] = 300 + str.charCodeAt(q);
    }
  });
  const b = ["", "", "", "", ""];
  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      const lv = lum[r * W + c];
      let ch: string, band: number;
      if (lv >= 300) { ch = String.fromCharCode(lv - 300); band = ch === "#" ? 4 : 3; }
      else if (lv >= 200) { ch = lv === 200 ? "=" : "-"; band = 1; }
      else { ch = lv < 0 ? " " : SHADES[lv]; band = lv < 0 ? -1 : lv < 4 ? 0 : lv < 8 ? 1 : 2; }
      for (let q = 0; q < 5; q++) b[q] += band === q ? ch : " ";
    }
    for (let q = 0; q < 5; q++) b[q] += "\n";
  }
  return b;
}

const LAYERS = [
  { color: "#3A3460" }, { color: "#7E6FC8" }, { color: "#D9D0FF" },
  { color: "#FFFFFF", fontWeight: 700, textShadow: "0 0 6px rgb(255 255 255 / .55)" },
  { color: "#FFD36B", fontWeight: 700, textShadow: "0 0 6px rgb(255 211 107 / .45)" },
];

export function Planet({ className = "" }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0.5);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0, seen = true;
    const run = () => {
      clearInterval(timer);
      if (seen && !document.hidden) timer = window.setInterval(() => setT((x) => x + 0.025), 80);
    };
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); });
    io.observe(box.current!);
    document.addEventListener("visibilitychange", run);
    return () => { clearInterval(timer); io.disconnect(); document.removeEventListener("visibilitychange", run); };
  }, []);
  const frame = planet(t);
  return (
    <div ref={box} aria-hidden className={`relative shrink-0 ${className}`}
      style={{ width: 350, height: 210, font: "8px/1 var(--font-mono)", whiteSpace: "pre" }}>
      {frame.map((s, i) => (
        <pre key={i} style={{ position: "absolute", inset: 0, margin: 0, display: "flex", alignItems: "center", justifyContent: "center", font: "inherit", ...LAYERS[i] }}>{s}</pre>
      ))}
    </div>
  );
}
