"use client";
// The home search bar's glitch after it swallows the UFO: comic-book multiverse style, in ASCII and the app's colours.
// It animates "on twos": it holds a frame, then bursts. Each burst tears rows sideways, throws block-glyph
// bands across the bar and splits everything into offset violet and teal copies. Once `text` arrives (the
// name of the team the alien coughed up) and the noise has run a while, the noise drains away and the
// letters scramble out of it, one by one, right where you'd type in the search box. Then onDone fires.
import { useEffect, useRef, useState } from "react";

const GLYPHS = "#@%&*+=-:/\\|<>[]{}~^$?!01";
const BLOCKS = "█▓▒░▚▞▀▄";
// The app's own colours: violet (action) and the background's teal for the split, lavender for the glyphs.
const VIOLET = "#7d62ff", TEAL = "#4fb3bf", LAVENDER = "#c9bfff";
const RH = 14; // noise row height, px (13px mono)
const pick = (s: string) => s[Math.floor(Math.random() * s.length)];

type Frame = { rows: string[]; shift: number[]; split: number; word: string; wsplit: number };

export function AsciiGlitch({ text, onDone, textLeft = 46, minMs = 1200 }: {
  text: string | null; onDone: () => void; textLeft?: number; minMs?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [f, setF] = useState<Frame | null>(null);
  const live = useRef({ text, onDone });
  live.current = { text, onDone };

  useEffect(() => {
    const el = box.current!;
    const probe = document.createElement("span");
    probe.className = "font-mono text-[13px]"; probe.textContent = "0".repeat(20);
    el.appendChild(probe); const cw = probe.getBoundingClientRect().width / 20 || 7.8; probe.remove();
    const cols = Math.ceil(el.clientWidth / cw) + 2, rows = Math.max(3, Math.floor((el.clientHeight - 14) / RH));
    const t0 = performance.now();
    let lockAt = 0, done = false, grid: string[][] = [], shift: number[] = [];
    const settleAt: number[] = []; // per letter, 0..1 point in the lock where it lands

    const burst = (amount: number) => {
      grid = Array.from({ length: rows }, () => Array.from({ length: cols }, () => (Math.random() < 0.12 * amount ? pick(GLYPHS) : " ")));
      for (let y = 0; y < rows; y++) {
        const bands = Math.random() < 0.7 * amount ? 1 + Math.floor(Math.random() * 2) : 0;
        for (let b = 0; b < bands; b++) {
          const x0 = Math.floor(Math.random() * cols), len = 3 + Math.floor(Math.random() * 18 * amount), ch = pick(BLOCKS);
          for (let x = x0; x < Math.min(cols, x0 + len); x++) grid[y][x] = ch;
        }
      }
      shift = grid.map(() => (Math.random() < 0.5 * amount ? (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 40) * amount : 0));
    };
    const fizz = (amount: number) => { // between bursts: a few cells flicker, the frame otherwise holds
      for (let n = 0; n < cols * rows * 0.03 * amount; n++) {
        const y = Math.floor(Math.random() * rows), x = Math.floor(Math.random() * cols);
        grid[y][x] = Math.random() < 0.5 ? " " : pick(GLYPHS);
      }
    };
    const drain = (k: number) => { for (const row of grid) for (let x = 0; x < cols; x++) if (row[x] !== " " && Math.random() < k) row[x] = " "; };

    burst(1.4);
    const id = setInterval(() => {
      const now = performance.now(), age = now - t0, txt = live.current.text;
      if (txt && !lockAt && age > minMs) {
        lockAt = now;
        for (let i = 0; i < txt.length; i++) settleAt[i] = 0.15 + 0.7 * (i / Math.max(1, txt.length - 1)) * (0.6 + 0.4 * Math.random());
      }
      const lock = lockAt ? Math.min(1, (now - lockAt) / 900) : 0;
      const loud = 1 - lock;
      if (!lockAt && Math.random() < (age < 300 ? 0.9 : 0.42)) burst(age < 300 ? 1.4 : 0.6 + Math.random() * 0.6);
      else if (lockAt) { drain(0.18 + lock * 0.5); shift = shift.map((s) => s * 0.6); if (Math.random() < 0.25 * loud) fizz(0.6 * loud); }
      else fizz(1);
      const word = txt
        ? [...txt].map((c, i) => (c === " " ? " " : lock >= settleAt[i] ? c : lock > 0 ? pick(GLYPHS + BLOCKS) : Math.random() < 0.5 ? pick(BLOCKS) : " ")).join("")
        : "";
      const hit = Math.random() < 0.3;
      setF({
        rows: grid.map((r) => r.join("")),
        shift: [...shift],
        split: (hit ? 4 + Math.random() * 5 : 1.5 + Math.random() * 1.5) * loud,
        word, wsplit: (2 + Math.random() * 4) * loud,
      });
      if (lock >= 1 && !done) { done = true; setTimeout(() => live.current.onDone(), 380); }
    }, 80); // ~12 fps: the choppy "on twos" feel
    return () => clearInterval(id);
  }, [minMs]);

  const noise = (color: string, dx: number, dy: number, blend: boolean) => (
    <pre aria-hidden className="absolute left-0 top-[7px] m-0 font-mono text-[13px] leading-[14px] whitespace-pre pointer-events-none"
      style={{ color, transform: `translate(${dx}px, ${dy}px)`, mixBlendMode: blend ? "screen" : undefined }}>
      {f?.rows.map((l, i) => <div key={i} style={{ transform: `translateX(${f.shift[i]}px)` }}>{l}</div>)}
    </pre>
  );
  // the name, in the search box's own font and place, so the hand-off to the real input is seamless
  const word = (color: string, dx: number, blend: boolean) => (
    <span aria-hidden className="absolute top-1/2 -translate-y-1/2 text-[16px] whitespace-pre pointer-events-none"
      style={{ left: textLeft + dx, color, mixBlendMode: blend ? "screen" : undefined }}>{f?.word}</span>
  );
  const s = f?.split ?? 0, w = f?.wsplit ?? 0;
  return (
    <div ref={box} className="absolute inset-0 overflow-hidden rounded-[inherit] bg-canvas/90" role="status" aria-label="Glitching">
      {/* halftone-ish dot screen, like a comic print */}
      <div className="absolute inset-0 opacity-25 bg-[radial-gradient(rgb(142_117_255/.9)_1px,transparent_1.2px)] bg-[length:5px_5px]" />
      {noise(VIOLET, -s, 0, true)}
      {noise(TEAL, s, s / 4, true)}
      {noise(LAVENDER, 0, 0, false)}
      {word(VIOLET, -w, true)}
      {word(TEAL, w, true)}
      {word("#f4f3f8", 0, false)}
    </div>
  );
}
