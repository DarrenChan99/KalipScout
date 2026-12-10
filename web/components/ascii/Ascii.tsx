"use client";
// Plays a viewport-sized ascii.rest piece behind the UI. mount() does the canvas, the rAF loop at the piece's fps,
// pausing offscreen / on hidden tabs, and the still frame for reduced motion; this only picks cols×rows to fill
// the element and rebuilds when that changes (mount fixes the aspect ratio from meta).
import { useEffect, useRef, type RefObject } from "react";
import { mount } from "ascii.rest";
import { deepSpace, type Perch } from "./deepSpace";

const CELL_W = 8; // px per column; rows are 2× as tall

export function DeepSpace({ compact = false, perchRef, className = "" }: { compact?: boolean; perchRef?: RefObject<HTMLElement | null>; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    let stop = () => {}, size = "", timer = 0;
    const build = () => {
      const cols = Math.ceil(el.clientWidth / CELL_W), rows = Math.ceil(el.clientHeight / (CELL_W * 2));
      if (!cols || !rows || `${cols}x${rows}` === size) return;
      size = `${cols}x${rows}`;
      stop();
      el.replaceChildren();
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      el.append(canvas);
      // The card's top edge in cells, read each frame so Blip lands on it wherever layout puts it.
      const perch = perchRef && ((): Perch | null => {
        const r = perchRef.current?.getBoundingClientRect(), b = el.getBoundingClientRect();
        const w = b.width / cols;
        return r ? { x0: (r.left - b.left) / w, x1: (r.right - b.left) / w, y: (r.top - b.top) / (w * 2) } : null;
      });
      stop = mount(canvas, deepSpace(cols, rows, { compact, perch: perch || undefined }));
    };
    build();
    const ro = new ResizeObserver(() => { clearTimeout(timer); timer = window.setTimeout(build, 200); });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(timer); stop(); };
  }, [compact, perchRef]);
  return <div ref={box} className={`absolute inset-0 overflow-hidden pointer-events-none ${className}`} />;
}
