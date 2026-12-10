'use client';
// A drop-in for <select> whose open list is drawn by us, in the app's theme, instead of by the OS.
// Takes the same <option> / <optgroup> children and calls onChange with { target: { value } }, so a call site
// only swaps the tag. Keyboard: arrows, Home/End, Enter/Space, Esc, Tab, and type to jump. Long lists
// (over 12) get a filter box. The list renders in a portal so cards with overflow can't clip it.
import { Children, isValidElement, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type Opt = { value: string; label: string; disabled?: boolean; group?: string };
type OptionProps = { value?: string | number; children?: ReactNode; disabled?: boolean };
type GroupProps = { label?: string; children?: ReactNode };

const text = (n: ReactNode): string =>
  n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n)
    : Array.isArray(n) ? n.map(text).join('') : isValidElement(n) ? text((n.props as { children?: ReactNode }).children) : '';

function parse(children: ReactNode, group?: string): Opt[] {
  const out: Opt[] = [];
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    const el = c as ReactElement<OptionProps & GroupProps>;
    if (el.type === 'optgroup') out.push(...parse(el.props.children, el.props.label));
    else if (el.type === 'option') {
      const label = text(el.props.children);
      out.push({ value: el.props.value != null ? String(el.props.value) : label, label, disabled: el.props.disabled, group });
    } else if (el.props.children) out.push(...parse(el.props.children, group)); // fragments and wrappers
  });
  return out;
}

export function Select({ value, onChange, children, className = '', disabled, ...aria }: {
  value: string | number | null | undefined;
  onChange: (e: { target: { value: string } }) => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const opts = useMemo(() => parse(children), [children]);
  const v = value == null ? '' : String(value);
  const cur = opts.find((o) => o.value === v) ?? opts[0];
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; width: number; max: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null), list = useRef<HTMLUListElement>(null), filter = useRef<HTMLInputElement>(null);
  const id = useId();
  const long = opts.length > 12;
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? opts.filter((o) => o.label.toLowerCase().includes(s)) : opts;
  }, [opts, q]);

  const place = () => {
    const r = btn.current!.getBoundingClientRect(), vh = innerHeight, below = vh - r.bottom - 12, above = r.top - 12;
    const up = below < 240 && above > below;
    const width = Math.min(Math.max(r.width, 220), innerWidth - 16), left = Math.min(Math.max(8, r.left), innerWidth - width - 8);
    setPos(up ? { left, bottom: vh - r.top + 6, width, max: Math.min(360, above) } : { left, top: r.bottom + 6, width, max: Math.min(360, below) });
  };
  const show = () => {
    if (disabled) return;
    place(); setQ(''); setHi(Math.max(0, opts.findIndex((o) => o.value === v))); setOpen(true);
  };
  const close = (focus = true) => { setOpen(false); if (focus) btn.current?.focus(); };
  const choose = (o: Opt | undefined) => {
    if (!o || o.disabled) return;
    close();
    if (o.value !== v) onChange({ target: { value: o.value } });
  };

  // Keep the list attached on scroll/resize; close on outside clicks.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!list.current?.parentElement?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) close(false); };
    const re = () => place();
    addEventListener('pointerdown', away, true); addEventListener('resize', re); addEventListener('scroll', re, true);
    if (long) filter.current?.focus(); else list.current?.focus();
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('resize', re); removeEventListener('scroll', re, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (open) list.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' }); }, [open, hi]);
  useEffect(() => { setHi(0); }, [q]);

  const typed = useRef({ s: '', t: 0 });
  const key = (e: React.KeyboardEvent) => {
    const step = (d: number) => {
      e.preventDefault();
      if (!shown.length) return;
      let i = hi;
      for (let n = 0; n < shown.length; n++) { i = (i + d + shown.length) % shown.length; if (!shown[i].disabled) break; }
      setHi(i);
    };
    if (e.key === 'ArrowDown') step(1);
    else if (e.key === 'ArrowUp') step(-1);
    else if (e.key === 'Home') { e.preventDefault(); setHi(0); }
    else if (e.key === 'End') { e.preventDefault(); setHi(shown.length - 1); }
    else if (e.key === 'Enter' || (e.key === ' ' && !long)) { e.preventDefault(); choose(shown[hi]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close(false);
    else if (!long && e.key.length === 1) { // type-ahead
      const now = Date.now(), t = typed.current;
      t.s = now - t.t > 700 ? e.key.toLowerCase() : t.s + e.key.toLowerCase(); t.t = now;
      const i = shown.findIndex((o) => o.label.toLowerCase().startsWith(t.s));
      if (i >= 0) setHi(i);
    }
  };

  return (
    <>
      <button ref={btn} type="button" className={`selbtn ${className}`} disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        aria-label={aria['aria-label']} onClick={() => (open ? close() : show())}
        onKeyDown={(e) => { if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); show(); } }}>
        <span className="selval">{cur?.label ?? ''}</span>
        <svg className="selchev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && pos && createPortal(
        <div className="selpop" style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }} onKeyDown={key}>
          {long && <input ref={filter} className="selfilter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type to filter" aria-label="Filter options" spellCheck={false} autoComplete="off" />}
          <ul ref={list} id={id} role="listbox" tabIndex={-1} aria-label={aria['aria-label']} aria-activedescendant={`${id}-${hi}`} style={{ maxHeight: pos.max - (long ? 46 : 0) }}>
            {shown.map((o, i) => (
              <li key={`${o.group ?? ''}:${o.value}`} id={`${id}-${i}`} data-i={i} role="option" aria-selected={o.value === v} aria-disabled={o.disabled || undefined}
                className={`${i === hi ? 'hi' : ''}${o.disabled ? ' dis' : ''}`}
                onPointerMove={() => i !== hi && setHi(i)} onClick={() => choose(o)}>
                {o.group && (i === 0 || shown[i - 1].group !== o.group) && <span className="selgroup">{o.group}</span>}
                <span className="selopt">
                  <svg className="selcheck" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                  {o.label}
                </span>
              </li>
            ))}
            {!shown.length && <li className="selnone">No matches</li>}
          </ul>
        </div>,
        document.body,
      )}
    </>
  );
}
