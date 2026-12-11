"use client";
// Easter egg on the start screen: a flying saucer with a little green alien drifts past now and then.
// Drawn in ASCII to match the deep-space scene. Grab it and throw it: it leaves your hand at the speed you let go
// with, tumbles, bounces off the screen edges and the search bar, gets dizzy, then straightens out and flies off.
// Thrown hard enough into the search bar, it gets swallowed instead (see app/page.tsx).
import { useEffect, useRef, useState } from "react";

type Mode = "wait" | "fly" | "held" | "thrown" | "leave" | "swallow";
type Mood = "fly" | "held" | "thrown" | "dizzy" | "grumpy";
const W = 64, H = 44; // ship size, px
const SWALLOW = 22; // px per 16 ms (~1300 px/s): a throw at least this fast into the bar gets swallowed; slower ones bounce
const BOUNCE = 0.8; // speed kept after hitting the bar

// Optional: `into` is an element that swallows the ship when it's thrown into it (the home search bar).
// onSwallow fires as it starts getting sucked in, onSwallowed once it's gone. onBump(dx, dy, hard) fires when it
// bounces off: (dx, dy) is the direction it was moving, hard is 0..1.
export function AlienShip({ into, onSwallow, onSwallowed, onBump }: {
  into?: React.RefObject<HTMLElement | null>; onSwallow?: () => void; onSwallowed?: () => void;
  onBump?: (dx: number, dy: number, hard: number) => void;
} = {}) {
  const el = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null); // rotates and shrinks
  const [mood, setMood] = useState<Mood>("fly");
  const s = useRef({
    mode: "wait" as Mode, x: -W, y: 120, vx: 0, vy: 0, rot: 0, spin: 0, scale: 1, sx: 0, sy: 0, t: 0, dir: 1, baseY: 120,
    wait: 0, grab: { dx: 0, dy: 0 }, trail: [] as { x: number; y: number; t: number }[], calm: 0, hitAt: 0, inBar: false,
  });

  const cb = useRef({ into, onSwallow, onSwallowed, onBump });
  cb.current = { into, onSwallow, onSwallowed, onBump };

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    s.current.wait = 400; // flies in right as the page opens; after that it comes back now and then
    let raf = 0, last = performance.now();
    const launch = () => {
      const k = s.current, vw = innerWidth, vh = innerHeight;
      k.dir = Math.random() < 0.5 ? 1 : -1;
      k.x = k.dir > 0 ? -W : vw;
      k.baseY = vh * (0.12 + Math.random() * 0.6);
      k.y = k.baseY; k.rot = 0; k.spin = 0; k.t = 0; k.scale = 1;
      k.vx = k.dir * (1.6 + Math.random() * 1.4); // px per 16 ms
      k.mode = "fly";
      setMood("fly");
    };
    type K = typeof s.current;
    // The ship's box (a little inset: the ASCII doesn't fill its corners) against the bar's box.
    const hitBar = (k: K, bar: DOMRect, now: number) => {
      const ix = 6, iy = 4;
      const ox = Math.min(k.x + W - ix - bar.left, bar.right - (k.x + ix));
      const oy = Math.min(k.y + H - iy - bar.top, bar.bottom - (k.y + iy));
      if (ox <= 0 || oy <= 0) { k.inBar = false; return; }
      if (k.inBar) return; // let go on top of the bar: it drifts off before the bar counts
      const speed = Math.hypot(k.vx, k.vy);
      if (speed >= SWALLOW) {
        k.mode = "swallow"; k.t = 0; k.sx = bar.left + bar.width / 2; k.sy = bar.top + bar.height / 2;
        setMood("dizzy");
        cb.current.onSwallow?.();
        return;
      }
      // Bounce: push out along the side it went in least, reflect that part of the velocity.
      const cx = k.x + W / 2, cy = k.y + H / 2;
      const hard = Math.min(1, speed / SWALLOW), dx = k.vx, dy = k.vy;
      if (ox < oy) {
        const left = cx < bar.left + bar.width / 2;
        k.x += left ? -ox : ox;
        k.vx = (left ? -1 : 1) * Math.max(1.5, Math.abs(k.vx) * BOUNCE);
        k.spin = -k.spin * 0.6 + k.vy * (left ? -0.5 : 0.5);
      } else {
        const above = cy < bar.top + bar.height / 2;
        k.y += above ? -oy : oy;
        k.vy = (above ? -1 : 1) * Math.max(1.5, Math.abs(k.vy) * BOUNCE);
        k.spin = -k.spin * 0.6 + k.vx * (above ? 0.5 : -0.5);
      }
      if (now - k.hitAt > 120) { // one bump per hit, not one per frame while it slides along
        k.hitAt = now;
        if (hard > 0.45) setMood("dizzy");
        cb.current.onBump?.(dx, dy, hard);
      }
    };
    const edges = (k: K, vw: number, vh: number) => {
      if (k.x < 0) { k.x = 0; k.vx = Math.abs(k.vx) * 0.75; k.spin = -k.spin * 0.6 + k.vy * 0.4; }
      if (k.x > vw - W) { k.x = vw - W; k.vx = -Math.abs(k.vx) * 0.75; k.spin = -k.spin * 0.6 - k.vy * 0.4; }
      if (k.y < 0) { k.y = 0; k.vy = Math.abs(k.vy) * 0.75; k.spin = -k.spin * 0.6 - k.vx * 0.4; }
      if (k.y > vh - H) { k.y = vh - H; k.vy = -Math.abs(k.vy) * 0.75; k.spin = -k.spin * 0.6 + k.vx * 0.4; }
    };
    const tick = (now: number) => {
      const dt = Math.min(48, now - last) / 16.67; last = now;
      const k = s.current, vw = innerWidth, vh = innerHeight;
      if (k.mode === "wait") {
        k.wait -= dt * 16.67;
        if (k.wait <= 0) launch();
      } else if (k.mode === "fly" || k.mode === "leave") {
        k.t += dt;
        k.x += k.vx * dt;
        if (k.mode === "fly") k.y = k.baseY + Math.sin(k.t / 22) * 26;
        else k.y += k.vy * dt;
        k.rot += (Math.sin(k.t / 22 + 1.2) * 6 * Math.sign(k.vx) - k.rot) * 0.08 * dt; // gentle banking
        if (k.x < -W * 1.5 || k.x > vw + W * 0.5 || k.y < -H * 2 || k.y > vh + H) {
          k.mode = "wait"; k.wait = 9000 + Math.random() * 12000;
        }
      } else if (k.mode === "swallow") { // spiral into the bar's middle, shrinking to nothing
        k.t += dt;
        const p = Math.min(1, k.t / 30), e = p * p;
        k.x += (k.sx - W / 2 - k.x) * 0.25 * dt; k.y += (k.sy - H / 2 - k.y) * 0.25 * dt;
        k.rot += (18 + 40 * e) * dt; k.scale = 1 - e;
        if (p >= 1) {
          k.mode = "wait"; k.wait = 20000 + Math.random() * 15000; k.scale = 1; k.x = -W * 3;
           cb.current.onSwallowed?.();
        }
      } else if (k.mode === "thrown") {
        // Moved in small steps (at most 6 px each), so a fast throw can't skip through the bar or an edge in one frame.
        const steps = Math.max(1, Math.ceil((Math.max(Math.abs(k.vx), Math.abs(k.vy)) * dt) / 6)), sd = dt / steps;
        const bar = cb.current.into?.current?.getBoundingClientRect();
        for (let i = 0; i < steps && k.mode === "thrown"; i++) {
          k.x += k.vx * sd; k.y += k.vy * sd;
          if (bar) hitBar(k, bar, now);
          if (k.mode !== "thrown") break;
          edges(k, vw, vh);
        }
        k.rot += k.spin * dt;
        const f = Math.pow(0.985, dt); k.vx *= f; k.vy *= f; k.spin *= Math.pow(0.97, dt); // space has a little drag, for fun
        k.spin = Math.max(-40, Math.min(40, k.spin));
        if (Math.hypot(k.vx, k.vy) < 0.6 && Math.abs(k.spin) < 1) {
          k.calm += dt;
          k.rot -= k.rot * 0.1 * dt; // level out
          if (k.calm > 70) { // recovered: fly off the nearer side
            setMood("grumpy");
            k.mode = "leave"; k.t = 0;
            k.vx = (k.x + W / 2 < vw / 2 ? -1 : 1) * 3.2; k.vy = -0.6;
          }
        } else k.calm = 0;
      }
      if (el.current) el.current.style.transform = `translate3d(${k.x}px, ${k.y}px, 0)`;
      if (body.current) body.current.style.transform = `rotate(${k.rot}deg) scale(${k.scale})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Secret: press "u" (for UFO) to call one over right away
    const key = (e: KeyboardEvent) => { if (e.key === "u" && s.current.mode === "wait" && !(e.target instanceof HTMLInputElement)) launch(); };
    addEventListener("keydown", key);
    return () => { cancelAnimationFrame(raf); removeEventListener("keydown", key); };
  }, []);

  const down = (e: React.PointerEvent) => {
    const k = s.current;
    if (k.mode === "wait" || k.mode === "swallow") return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ }
    k.mode = "held"; k.spin = 0; k.calm = 0;
    k.grab = { dx: e.clientX - k.x, dy: e.clientY - k.y };
    k.trail = [{ x: e.clientX, y: e.clientY, t: e.timeStamp || performance.now() }];
    setMood("held");
    
  };
  const move = (e: React.PointerEvent) => {
    const k = s.current;
    if (k.mode !== "held") return;
    const nx = e.clientX - k.grab.dx, ny = e.clientY - k.grab.dy;
    k.rot += (Math.max(-30, Math.min(30, (nx - k.x) * 0.6)) - k.rot) * 0.15; // sway with the drag, capped so fast drags don't flip it
    k.x = nx; k.y = ny;
    const now = e.timeStamp || performance.now();
    k.trail.push({ x: e.clientX, y: e.clientY, t: now });
    while (k.trail.length > 1 && now - k.trail[0].t > 150) k.trail.shift();
  };
  // Release speed = how far the pointer moved in the last 80 ms before letting go. Stop, then let go: it just
  // drops (well, floats). Flick: it flies at the flick's speed. The release point counts, so a pause right before
  // letting go isn't mistaken for the fast drag before it.
  const up = (e: React.PointerEvent) => {
    const k = s.current;
    if (k.mode !== "held") return;
    const t = e.timeStamp || performance.now();
    // A cancelled touch (the browser took the gesture) has no real release point: use the moves before it.
    if (e.type !== "pointercancel") k.trail.push({ x: e.clientX, y: e.clientY, t });
    const recent = k.trail.filter((p) => t - p.t <= 80);
    const a = recent[0], b = recent[recent.length - 1];
    const ms = b.t - a.t;
    const v = (d: number) => (ms >= 8 ? Math.max(-60, Math.min(60, (d / ms) * 16.67)) : 0);
    k.vx = v(b.x - a.x); k.vy = v(b.y - a.y);
    k.spin = Math.max(-40, Math.min(40, k.vx * 0.9 + k.vy * 0.3));
    k.mode = "thrown"; k.calm = 0;
    const bar = cb.current.into?.current?.getBoundingClientRect(); // let go on top of the bar: don't bounce/swallow until it's clear
    k.inBar = !!bar && k.x + W - 6 > bar.left && k.x + 6 < bar.right && k.y + H - 4 > bar.top && k.y + 4 < bar.bottom;
    const speed = Math.hypot(k.vx, k.vy);
    if (speed > 14) { setMood("dizzy");  }
    else { setMood("thrown");  }
  };

  return (
    <div ref={el} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      className="fixed left-0 top-0 z-30 select-none touch-none cursor-grab active:cursor-grabbing will-change-transform"
      style={{ width: W, height: H, transform: `translate3d(${-W * 2}px, 0, 0)` }} aria-hidden>
      <div ref={body} className="will-change-transform"><Saucer mood={mood} /></div>
    </div>
  );
}

// Drawn in the same monospace glyphs as the deep-space scene, in its colours. Small, and a bit of a ham:
// it blinks, grins and waves while flying, flails when grabbed, screams when thrown, sees stars when
// thrown hard, and sulks off afterwards. Antennae wobble the whole time (faster when it's upset).
const G = "#7CFF6B", HULL = "#8e75ff", HULL2 = "#5b45c9";
const FLY = ["(o.o)", "(o.o)", "(-.-)", "(o.o)", "(^.^)", "(o.o)", "(o.O)", "(o.o)", "(-.-)", "(^o^)"];
function Saucer({ mood }: { mood: Mood }) {
  const [f, setF] = useState(0);
  const fast = mood === "held" || mood === "dizzy" || mood === "thrown";
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setF((n) => n + 1), fast ? 120 : 260);
    return () => clearInterval(id);
  }, [fast]);
  const ant = mood === "dizzy" ? ["\\ /", "- -", "/ \\", "| |"][f % 4] : mood === "grumpy" ? "_ _" : ["\\ /", "| |", "/ \\", "| |"][f % 4];
  const slow = Math.floor(f / 3); // expressions change every ~0.8 s, antennae every frame
  const face =
    mood === "held" ? (f % 2 ? "\\(O0O)/" : "/(O0O)\\")
    : mood === "dizzy" ? (f % 2 ? "(@_@)" : "(@.@)")
    : mood === "thrown" ? "(>o<)"
    : mood === "grumpy" ? (f % 6 < 5 ? "(-_-)" : "(-_-)~")
    : slow % 14 === 13 ? (f % 2 ? "(^.^)/" : "(^.^)_") // wave now and then
    : FLY[slow % FLY.length];
  const c = (color: string, text: string, extra = "") => <span style={{ color }} className={extra}>{text}</span>;
  const light = (i: number) => c(i % 2 ? "#ff8a3d" : "#fff3b0", "o", i % 2 ? "ufo-blink ufo-blink-b" : "ufo-blink");
  return (
    <pre className="pointer-events-none select-none font-mono text-[11px] leading-[10px] tracking-normal text-center drop-shadow-[0_0_8px_rgb(124_255_107/.35)]"
      style={{ width: W, height: H, margin: 0 }}>
      {c(G, ant)}{"\n"}
      {c(G, face)}{"\n"}
      {c(HULL, "(")}{[0, 1, 2].map((i) => <span key={i}>{light(i)}{i < 2 && c(HULL, "=")}</span>)}{c(HULL, ")")}{"\n"}
      {c(HULL2, "'-...-'")}{mood === "fly" || mood === "grumpy" ? <>{"\n"}{c(G, f % 2 ? " ' . " : " . ' ", "opacity-40")}</> : null}
    </pre>
  );
}
