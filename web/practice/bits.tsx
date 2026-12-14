'use client';
// Small pieces shared by the practice screens (spec 013).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { mount } from 'ascii.rest';
import { hive } from '@/components/ascii/hive';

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

export function Seg<T extends string>({ value, opts, onChange, label }: { value: T; opts: [T, string, string?][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="psg" role="group" aria-label={label}>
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
    canvas.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block';
    box.current!.append(canvas);
    const stop = mount(canvas, hive());
    return () => { stop(); canvas.remove(); };
  }, []);
  return <div ref={box} className="hive-art" />;
}
