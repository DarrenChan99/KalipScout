'use client';
// Small pieces shared by the practice screens (spec 013).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { mount } from 'ascii.rest';
import { hive } from '@/components/ascii/hive';
import { hoverBold } from '@/components/ascii/hover';
import { paintPixels, ringedPlanet, type SceneLive } from '@/components/ascii/ringedPlanet';
import { AlienShip } from '@/components/AlienShip';

const ic = (p: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>
);
export const I = {
  dots: ic(<><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></>),
  pen: ic(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M14 6l4 4" /></>),
  undo: ic(<><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>),
  snd: ic(<><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 9a4 4 0 0 1 0 6" /></>),
  mute: ic(<><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M17 9l5 6M22 9l-5 6" /></>),
  bin: ic(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />),
};

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Segmented choice with a purple pill that slides to the picked option (measured, so any label width works). */
export function Seg<T extends string>({ value, opts, onChange, label }: { value: T; opts: [T, string, string?][]; onChange: (v: T) => void; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const place = () => { const b = el.querySelector<HTMLElement>('[aria-pressed=true]'); setPill(b ? { x: b.offsetLeft, w: b.offsetWidth } : null); };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div className="psg" ref={box} role="group" aria-label={label}>
      {pill && <i className="psg-pill" aria-hidden style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} />}
      {opts.map(([v, l, d]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}{d && <small>{d}</small>}</button>
      ))}
    </div>
  );
}

export function Drivers({ list, value, onChange }: { list: string[]; value: string; onChange: (v: string) => void }) {
  const [adding, setAdding] = useState(false);
  const names = value && !list.includes(value) ? [value, ...list] : list;
  const commit = (v: string) => { v = v.trim(); if (v) onChange(v); setAdding(false); };
  return (
    <div className="drv">
      {names.map((n) => <button key={n} type="button" className="chipb" aria-pressed={value === n} onClick={() => onChange(value === n ? '' : n)}>{n}</button>)}
      {adding
        ? <input className="chipb" autoFocus placeholder="Name" aria-label="New driver name" maxLength={24}
            onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setAdding(false); }} />
        : <button type="button" className="chipb add" onClick={() => setAdding(true)}>+ Add driver</button>}
    </div>
  );
}

export function Volt({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  const [s, setS] = useState(value == null ? '' : String(value));
  return (
    <label className="field">
      <input type="number" inputMode="decimal" step="0.1" min="0" max="16" placeholder="12.9" aria-label="Battery voltage" value={s}
        onChange={(e) => { setS(e.target.value); const n = parseFloat(e.target.value); onChange(Number.isFinite(n) && n > 0 && n < 20 ? n : null); }} />
      <span>V</span>
    </label>
  );
}

/** The ASCII hive (decoration): a canvas sized to its box, still frame under reduced motion (mount handles it). */
export function HiveArt() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;color:#F2F2F4';
    box.current!.append(canvas);
    const stop = mount(canvas, hive());
    return () => { stop(); canvas.remove(); };
  }, []);
  return <div ref={box} className="hive-art" />;
}

const CELL = 7; // px per column (rows are twice as tall)

/** Start-screen scene: the ringed planet over the match clock, plus the alien to throw around.
 *  clock/span follow the picked match type; the cursor and clicks go into `live` for the scene to react to. */
export function SpaceHero({ clock, span }: { clock: string; span: [number, number] | null }) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<SceneLive>({ clock, span, changed: 0, px: null, py: null, ripples: [] });
  const n = useRef({ hits: 0, best: 0 }); // bounce count this throw, best ever
  const [hits, setHits] = useState(0);
  const [best, setBest] = useState(0);

  useEffect(() => { // a new match type: new digits, with a quick scramble
    const l = live.current;
    if (l.clock !== clock) l.changed = performance.now();
    l.clock = clock; l.span = span;
  }, [clock, span]);

  useEffect(() => {
    try { n.current.best = Number(localStorage.getItem('ks-alien-best')) || 0; setBest(n.current.best); } catch { /* storage blocked */ }
    const el = box.current!;
    let stop = () => {}, size = '', timer = 0;
    const build = () => {
      const cols = Math.ceil(el.clientWidth / CELL), rows = Math.ceil(el.clientHeight / (CELL * 2));
      if (cols < 20 || rows < 14 || `${cols}x${rows}` === size) return;
      size = `${cols}x${rows}`;
      stop();
      el.querySelectorAll('canvas').forEach((c) => c.remove());
      const sky = document.createElement('canvas'), px = document.createElement('canvas');
      sky.setAttribute('aria-hidden', 'true'); px.setAttribute('aria-hidden', 'true');
      px.className = 'px';
      el.prepend(sky, px);
      const stopSky = mount(sky, hoverBold(ringedPlanet(cols, rows, live.current), sky));
      // Pixel layer on top, same grid: planet, ring and clock.
      const cell = el.clientWidth / cols, dpr = devicePixelRatio || 1;
      px.width = Math.round(cols * cell * dpr); px.height = Math.round(rows * cell * 2 * dpr);
      px.style.cssText = `width:${cols * cell}px;height:${rows * cell * 2}px`;
      const ctx = px.getContext('2d')!;
      ctx.scale(dpr, dpr);
      const t0 = performance.now();
      let raf = 0;
      const paint = () => { paintPixels(ctx, cols, rows, cell, live.current, (performance.now() - t0) / 1000); raf = requestAnimationFrame(paint); };
      if (reduced()) paintPixels(ctx, cols, rows, cell, live.current, 3.4); else paint();
      stop = () => { stopSky(); cancelAnimationFrame(raf); };
    };
    build();
    const ro = new ResizeObserver(() => { clearTimeout(timer); timer = window.setTimeout(build, 150); });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(timer); stop(); };
  }, []);

  const cell = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / CELL, y: (e.clientY - r.top) / (CELL * 2) };
  };
  const onHit = (hard: number) => {
    if (hard < 0.08) return; // a nudge against the wall isn't a bounce
    const k = n.current;
    setHits(++k.hits);
    if (k.hits > k.best) {
      setBest(k.best = k.hits);
      try { localStorage.setItem('ks-alien-best', String(k.best)); } catch { /* storage blocked */ }
    }
  };
  const onGrab = () => { n.current.hits = 0; setHits(0); };

  return (
    <div className="space-hero" ref={box}
      onPointerMove={(e) => { const c = cell(e); live.current.px = c.x; live.current.py = c.y; }}
      onPointerLeave={() => { live.current.px = live.current.py = null; }}
      onPointerDown={(e) => { const c = cell(e); live.current.ripples.push({ ...c, at: performance.now() }); }}>
      {hits > 0 && <span className="bounces" aria-live="polite">{hits} {hits === 1 ? 'bounce' : 'bounces'}{best > hits ? ` · best ${best}` : ' · best!'}</span>}
      <AlienShip look="pixel" home={box} onHit={onHit} onGrab={onGrab} />
    </div>
  );
}
