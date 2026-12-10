"use client";
// Full-screen loader: compact deep-space scene (black hole + Blip), thinking dots, status words that scramble in.
import { useEffect, useState } from "react";
import { DeepSpace } from "./Ascii";

export const WORDS = ["Crafting…", "Building…", "Plotting trajectories…", "Calibrating thrusters…", "Aligning orbits…", "Scanning the field…", "Pulling FIRST data…", "Docking…"];
const GLYPHS = "ABCDEFGHJKLMNPQRSTUVWXYZ#%*+=<>/\\";

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Text that decodes from random glyphs, left to right, whenever `text` changes. */
export function Scramble({ text, ms = 450, className = "" }: { text: string; ms?: number; className?: string }) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (reduced()) { setShown(text); return; }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms), done = Math.floor(k * text.length);
      setShown(text.split("").map((c, i) => (i < done || c === " " || c === "…" ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(""));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, ms]);
  return <span className={className}>{shown}</span>;
}

function Dots() {
  const [i, setI] = useState(0);
  useEffect(() => { const id = setInterval(() => setI((x) => x + 1), 220); return () => clearInterval(id); }, []);
  return (
    <span aria-hidden className="inline-flex w-[3ch] justify-between text-action">
      {[0, 1, 2].map((d) => <span key={d}>{"·•●•"[(i + 4 - d) % 4]}</span>)}
    </span>
  );
}

export function Loader({ words = WORDS, every = 1600 }: { words?: string[]; every?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => { const id = setInterval(() => setN((x) => x + 1), every); return () => clearInterval(id); }, [every]);
  const word = words[n % words.length];
  return (
    <div className="fixed inset-0 z-50 bg-canvas">
      <DeepSpace compact />
      <div role="status" aria-live="polite" className="absolute inset-x-0 bottom-[14vh] flex flex-col items-center gap-3 px-4">
        <Dots />
        <Scramble text={word} className="num text-[15px] text-text-body tracking-wide" />
      </div>
    </div>
  );
}
