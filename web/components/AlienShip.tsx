"use client";
// Easter egg on the start screen: a flying saucer with a little green alien drifts past now and then.
// Grab it and throw it: it tumbles, bounces off the edges, gets dizzy, then straightens out and flies off.
import { useEffect, useRef, useState } from "react";

type Mode = "wait" | "fly" | "held" | "thrown" | "leave";
const W = 96, H = 64; // ship size, px

export function AlienShip() {
  const el = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null); // rotates; the speech bubble stays upright
  const [say, setSay] = useState("");
  const [dizzy, setDizzy] = useState(false);
  const s = useRef({
    mode: "wait" as Mode, x: -W, y: 120, vx: 0, vy: 0, rot: 0, spin: 0, t: 0, dir: 1, baseY: 120,
    wait: 0, grab: { dx: 0, dy: 0 }, trail: [] as { x: number; y: number; t: number }[], calm: 0,
  });

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    s.current.wait = 2500 + Math.random() * 4000; // first visit
    let raf = 0, last = performance.now();
    const quip = (txt: string, ms = 1400) => { setSay(txt); window.setTimeout(() => setSay((v) => (v === txt ? "" : v)), ms); };
    const launch = () => {
      const k = s.current, vw = innerWidth, vh = innerHeight;
      k.dir = Math.random() < 0.5 ? 1 : -1;
      k.x = k.dir > 0 ? -W : vw;
      k.baseY = vh * (0.12 + Math.random() * 0.6);
      k.y = k.baseY; k.rot = 0; k.spin = 0; k.t = 0;
      k.vx = k.dir * (1.6 + Math.random() * 1.4); // px per 16 ms
      k.mode = "fly";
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
      } else if (k.mode === "thrown") {
        k.x += k.vx * dt; k.y += k.vy * dt; k.rot += k.spin * dt;
        const f = Math.pow(0.985, dt); k.vx *= f; k.vy *= f; k.spin *= Math.pow(0.97, dt); // space has a little drag, for fun
        if (k.x < 0) { k.x = 0; k.vx = Math.abs(k.vx) * 0.75; k.spin = -k.spin * 0.8 + k.vy * 0.4; }
        if (k.x > vw - W) { k.x = vw - W; k.vx = -Math.abs(k.vx) * 0.75; k.spin = -k.spin * 0.8 - k.vy * 0.4; }
        if (k.y < 0) { k.y = 0; k.vy = Math.abs(k.vy) * 0.75; k.spin = -k.spin * 0.8 - k.vx * 0.4; }
        if (k.y > vh - H) { k.y = vh - H; k.vy = -Math.abs(k.vy) * 0.75; k.spin = -k.spin * 0.8 + k.vx * 0.4; }
        if (Math.hypot(k.vx, k.vy) < 0.6 && Math.abs(k.spin) < 1) {
          k.calm += dt;
          k.rot -= k.rot * 0.1 * dt; // level out
          if (k.calm > 70) { // recovered: fly off the nearer side
            setDizzy(false);
            k.mode = "leave"; k.t = 0;
            k.vx = (k.x + W / 2 < vw / 2 ? -1 : 1) * 3.2; k.vy = -0.6;
            quip(["Rude.", "I'm telling my mom.", "Never coming back here.", "Earthlings, smh."][Math.floor(Math.random() * 4)], 1800);
          }
        } else k.calm = 0;
      }
      if (el.current) el.current.style.transform = `translate3d(${k.x}px, ${k.y}px, 0)`;
      if (body.current) body.current.style.transform = `rotate(${k.rot}deg)`;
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
    if (k.mode === "wait") return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ }
    k.mode = "held"; k.spin = 0; k.calm = 0;
    k.grab = { dx: e.clientX - k.x, dy: e.clientY - k.y };
    k.trail = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    setDizzy(false);
    setSay(["Hey!", "Put me down!", "Ack!", "Unhand me!"][Math.floor(Math.random() * 4)]);
  };
  const move = (e: React.PointerEvent) => {
    const k = s.current;
    if (k.mode !== "held") return;
    const nx = e.clientX - k.grab.dx, ny = e.clientY - k.grab.dy;
    k.rot += ((nx - k.x) * 0.6 - k.rot) * 0.2; // sway with the drag
    k.x = nx; k.y = ny;
    const now = performance.now();
    k.trail.push({ x: e.clientX, y: e.clientY, t: now });
    while (k.trail.length > 2 && now - k.trail[0].t > 90) k.trail.shift();
  };
  const up = () => {
    const k = s.current;
    if (k.mode !== "held") return;
    const a = k.trail[0], b = k.trail[k.trail.length - 1];
    const ms = Math.max(16, b.t - a.t);
    k.vx = Math.max(-60, Math.min(60, ((b.x - a.x) / ms) * 16.67));
    k.vy = Math.max(-60, Math.min(60, ((b.y - a.y) / ms) * 16.67));
    k.spin = k.vx * 0.9 + k.vy * 0.3;
    k.mode = "thrown";
    const speed = Math.hypot(k.vx, k.vy);
    if (speed > 14) { setDizzy(true); setSay(["WHEEEE", "AAAAA", "not the face", "brb, orbiting"][Math.floor(Math.random() * 4)]); }
    else setSay("");
  };

  return (
    <div ref={el} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      className="fixed left-0 top-0 z-30 select-none touch-none cursor-grab active:cursor-grabbing will-change-transform"
      style={{ width: W, height: H, transform: `translate3d(${-W * 2}px, 0, 0)` }} aria-hidden>
      {say && (
        <span className="absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#7CFF6B] text-[#0b0b10] text-[11px] font-semibold px-2 py-0.5 num">
          {say}
        </span>
      )}
      <div ref={body} className="will-change-transform"><Saucer dizzy={dizzy} /></div>
    </div>
  );
}

function Saucer({ dizzy }: { dizzy: boolean }) {
  return (
    <svg viewBox="0 0 96 64" width={W} height={H} className="pointer-events-none overflow-visible drop-shadow-[0_0_14px_rgb(124_255_107/.35)]">
      {/* tractor-beam glow */}
      <ellipse cx="48" cy="58" rx="20" ry="4" fill="#7CFF6B" opacity=".18" />
      {/* the alien: green head, big black eyes, antennae */}
      <g>
        <path d="M41 13 37 4M55 13 59 4" stroke="#5BD94C" strokeWidth="2" strokeLinecap="round" />
        <circle cx="37" cy="4" r="2.4" fill="#7CFF6B" />
        <circle cx="59" cy="4" r="2.4" fill="#7CFF6B" />
        <ellipse cx="48" cy="24" rx="13" ry="14" fill="#7CFF6B" />
        {dizzy ? (
          <g stroke="#0b0b10" strokeWidth="2" strokeLinecap="round" fill="none">
            <path d="M39 20l5 5M44 20l-5 5M52 20l5 5M57 20l-5 5" />
          </g>
        ) : (
          <g fill="#0b0b10">
            <ellipse cx="42.5" cy="23" rx="4.2" ry="5.6" transform="rotate(-18 42.5 23)" />
            <ellipse cx="53.5" cy="23" rx="4.2" ry="5.6" transform="rotate(18 53.5 23)" />
            <circle cx="41.4" cy="21" r="1.1" fill="#fff" />
            <circle cx="52.4" cy="21" r="1.1" fill="#fff" />
          </g>
        )}
        <path d={dizzy ? "M45 32q3 -2 6 0" : "M45 31q3 2 6 0"} stroke="#0b0b10" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </g>
      {/* glass dome */}
      <path d="M28 36a20 22 0 0 1 40 0Z" fill="#9fd8ff" opacity=".28" stroke="#c9ecff" strokeOpacity=".55" strokeWidth="1.2" />
      <path d="M34 26a14 14 0 0 1 8-8" stroke="#fff" strokeOpacity=".6" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {/* saucer body */}
      <ellipse cx="48" cy="41" rx="44" ry="11" fill="#6e50ff" />
      <ellipse cx="48" cy="38" rx="44" ry="8" fill="#8e75ff" />
      <ellipse cx="48" cy="46" rx="24" ry="5" fill="#5b45c9" />
      {[14, 31, 48, 65, 82].map((x, i) => (
        <circle key={x} cx={x} cy={i % 2 ? 42 : 41} r="2.6" fill={i % 2 ? "#ff8a3d" : "#fff3b0"}>
          <animate attributeName="opacity" values="1;.25;1" dur="1.2s" begin={`${i * 0.2}s`} repeatCount="indefinite" />
        </circle>
      ))}
    </svg>
  );
}
