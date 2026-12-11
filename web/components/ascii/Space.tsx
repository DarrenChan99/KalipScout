"use client";
// Quiet ASCII weather behind every app page, and slow transitions between pages.
// - SpaceBackdrop: each part of the app has its own background (ambient.ts). It lives in the app layout, so
//   moving between pages never restarts it: when the part changes, the new background slowly fades in over
//   the old one (about 2 s) instead of cutting.
// - Voyage: the new page's content eases in. Switching tabs inside an event stays instant.
// - Reduced motion: backgrounds hold a still frame, and pages appear without fades.
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { mount } from "ascii.rest";
import { ambient, type Ambient } from "./ambient";
import { hoverBold } from "./hover";

const CELL_W = 8;
const FADE_MS = 2000;
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Which background a page gets. */
export function ambientFor(path: string): Ambient {
  const s = path.split("/").filter(Boolean);
  if (s[0] === "events") return s.length >= 3 ? "clouds" : "haze";
  if (s[0] === "teams") return "flow";
  if (s[0] === "record") return "mist";
  if (s[0] === "space") return "aurora";
  return "haze";
}

function AmbientLayer({ kind, shown }: { kind: Ambient; shown: boolean }) {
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
      stop = mount(canvas, hoverBold(ambient(kind, cols, rows), canvas)); // bold around the cursor
    };
    build();
    const ro = new ResizeObserver(() => { clearTimeout(timer); timer = window.setTimeout(build, 200); });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(timer); stop(); };
  }, [kind]);
  return (
    <div ref={box} data-ambient={kind} className="absolute inset-0 overflow-hidden ease-in-out motion-safe:transition-opacity"
      style={{ opacity: shown ? 1 : 0, transitionDuration: `${FADE_MS}ms` }} />
  );
}

export function SpaceBackdrop() {
  const kind = ambientFor(usePathname());
  // Layers on screen: the current one, plus any fading out for FADE_MS after a change.
  const [layers, setLayers] = useState<{ kind: Ambient; id: number; shown: boolean }[]>([]);
  const next = useRef(0);
  useEffect(() => {
    const id = ++next.current;
    setLayers((ls) => [...ls.filter((l) => l.kind !== kind).map((l) => ({ ...l, shown: false })), { kind, id, shown: false }]);
    // Show the new layer a moment later, once it has painted at 0, so the opacity transition actually runs.
    const show = setTimeout(() => setLayers((ls) => ls.map((l) => (l.id === id ? { ...l, shown: true } : l))), 60);
    const gc = setTimeout(() => setLayers((ls) => ls.filter((l) => l.id === id)), FADE_MS + 200);
    return () => { clearTimeout(show); clearTimeout(gc); };
  }, [kind]);
  return (
    <div aria-hidden className="fixed inset-0 z-0 pointer-events-none">
      {layers.map((l) => <AmbientLayer key={l.id} kind={l.kind} shown={l.shown} />)}
      {/* Veil: a little darker behind the middle, where the content is. */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_55%_55%,rgb(11_11_16/.45),rgb(11_11_16/.15)_75%,transparent)]" />
    </div>
  );
}

/** Which "place" a path is: a section, or one event. Changing place eases the page in; changing tab does not. */
const placeOf = (p: string) => {
  const s = p.split("/").filter(Boolean);
  return s[0] === "events" ? s.slice(0, 3).join("/") : s[0] ?? "";
};

export function Voyage({ children }: { children: ReactNode }) {
  const place = placeOf(usePathname());
  const prev = useRef<string | null>(null);
  const [moved, setMoved] = useState(false);
  useEffect(() => {
    const was = prev.current;
    prev.current = place;
    if (was !== null && was !== place && !reduced()) setMoved(true);
  }, [place]);
  return <div key={place} className={moved ? "voyage-arrive" : "voyage-first"}>{children}</div>;
}

/** For a link out of the sign-in screen (outside the app layout): fade the page out, then go. */
/** Same fade-out, for code that navigates on its own (search results, keyboard). */
export function voyageTo(href: string) {
  if (reduced()) { location.assign(href); return; }
  document.body.classList.add("voyage-leave");
  setTimeout(() => location.assign(href), 450);
}
export function leaveTo(e: MouseEvent<HTMLAnchorElement>) {
  if (reduced() || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  const href = e.currentTarget.href;
  document.body.classList.add("voyage-leave");
  setTimeout(() => location.assign(href), 450);
}
