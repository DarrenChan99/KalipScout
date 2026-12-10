"use client";
// The start screen's deep-space scene, carried through the whole app:
// - SpaceBackdrop: one scene behind every page. It lives in the app layout, so it keeps playing across
//   navigation instead of restarting, and a dim veil keeps cards and tables readable over it.
// - Voyage: moving to another section or event plays a short ASCII hyperspace jump (star streaks rushing
//   out of the middle in the scene's colours), then the new page drifts in. Tab switches inside an event
//   stay instant. Reduced motion: no jump, no drift.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DeepSpace } from "./Ascii";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SpaceBackdrop() {
  return (
    <div aria-hidden className="fixed inset-0 z-0 pointer-events-none">
      <DeepSpace className="opacity-[.8]" />
      {/* Veil: clearer at the top and edges, darker behind the middle where the content is. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_55%_55%,rgb(11_11_16/.62),rgb(11_11_16/.3)_75%,rgb(11_11_16/.1))]" />
    </div>
  );
}

// Full page loads between the app and the sign-in screen: the leaving page sets a flag, the arriving one jumps.
const FLAG = "ks:voyage";
export const depart = () => { try { sessionStorage.setItem(FLAG, String(Date.now())); } catch { /* private mode */ } };
function arrived() {
  try {
    const t = Number(sessionStorage.getItem(FLAG)); sessionStorage.removeItem(FLAG);
    return !reduced() && Date.now() - t < 8000;
  } catch { return false; }
}
/** The jump on its own, for pages outside the app layout (the sign-in screen). */
export function Arrival() {
  const [on, setOn] = useState(false);
  useEffect(() => { if (arrived()) setOn(true); }, []);
  return on ? <Warp /> : null;
}

/** Which "place" a path is: a section, or one event. Changing place is a voyage; changing tab is not. */
const placeOf = (p: string) => {
  const s = p.split("/").filter(Boolean);
  return s[0] === "events" ? s.slice(0, 3).join("/") : s[0] ?? "";
};

export function Voyage({ children }: { children: ReactNode }) {
  const place = placeOf(usePathname());
  const prev = useRef<string | null>(null);
  const [jump, setJump] = useState(0);
  useEffect(() => {
    const was = prev.current;
    prev.current = place;
    if (was === place) return; // same place (React re-running the effect)
    if (was === null ? arrived() : !reduced()) setJump((n) => n + 1); // first load: only when coming from /login
  }, [place]);
  // Leaving for the sign-in screen (outside this layout): the jump plays on arrival there.
  useEffect(() => {
    const click = (e: MouseEvent) => { if ((e.target as HTMLElement).closest?.('a[href^="/login"]')) depart(); };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);
  return (
    <>
      {jump > 0 && <Warp key={jump} />}
      <div key={place} className={jump > 0 ? "voyage-arrive" : undefined}>{children}</div>
    </>
  );
}

// Palette from the deep-space scene: lilac stars, violet, a little of the black hole's gold. Trails run * ≡ = - ·
const COLORS = ["#dcc8ff", "#9a76d1", "#563f80", "#ffd84a", "#c9f6ff"];
const MS = 560;

function Warp() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    const c = ref.current!, g = c.getContext("2d")!;
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    c.width = w * dpr; c.height = h * dpr; g.scale(dpr, dpr);
    const cx = w / 2, cy = h * 0.45, reach = Math.hypot(w, h) * 0.6;
    const stars = Array.from({ length: Math.round(Math.min(220, (w * h) / 5000)) }, () => ({
      a: Math.random() * Math.PI * 2, r: 10 + Math.random() * reach * 0.35, v: 0.6 + Math.random() * 0.9,
      c: COLORS[Math.random() < 0.08 ? 3 : Math.random() < 0.1 ? 4 : Math.floor(Math.random() * 3)],
    }));
    const mono = getComputedStyle(document.documentElement).getPropertyValue("--font-geist-mono").trim();
    g.font = `12px ${mono ? `${mono}, ` : ""}ui-monospace, monospace`;
    g.textAlign = "center"; g.textBaseline = "middle";
    const start = performance.now();
    let raf = 0;
    const draw = (now: number) => {
      const p = Math.min(1, (now - start) / MS);
      const speed = p < 0.55 ? (p / 0.55) ** 2 : 1; // accelerate into the jump
      const fade = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4; // then drop out of it
      g.clearRect(0, 0, w, h);
      // Flash of the nebula behind the streaks
      const glow = g.createRadialGradient(cx, cy, 0, cx, cy, reach);
      glow.addColorStop(0, `rgba(110,80,255,${0.22 * fade * Math.sin(p * Math.PI)})`);
      glow.addColorStop(1, "rgba(11,11,16,0)");
      g.fillStyle = glow; g.fillRect(0, 0, w, h);
      for (const s of stars) {
        const r = s.r + speed * reach * s.v;
        const len = Math.max(1, Math.round(1 + speed * 9 * s.v));
        g.fillStyle = s.c;
        for (let j = 0; j < len; j++) {
          const rr = r - j * 9, k = 1 - j / len;
          if (rr < 0) break;
          g.globalAlpha = fade * k * (0.35 + 0.65 * Math.min(1, rr / 120));
          g.fillText(j === 0 ? "*" : k > 0.66 ? "≡" : k > 0.4 ? "=" : k > 0.2 ? "-" : "·",
            cx + Math.cos(s.a) * rr, cy + Math.sin(s.a) * rr * 0.75);
        }
      }
      g.globalAlpha = 1;
      if (p < 1) raf = requestAnimationFrame(draw);
      else setDone(true);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  if (done) return null;
  return <canvas ref={ref} aria-hidden className="fixed inset-0 z-[60] w-screen h-screen pointer-events-none" />;
}
