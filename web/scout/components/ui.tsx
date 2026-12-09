import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmt, type Model } from '../lib/model';

let nav = (href: string) => { location.href = href; };
/** Set by the Next wrapper so in-app links use client navigation. */
export const setNav = (f: (href: string) => void) => { nav = f; };
export const go = (href: string) => nav(href);

/** Team number that shows the team's name on hover and opens its page on click. */
export function TeamNum({ model, num, focus, color, href, mark, note }: {
  model: Model; num: number; focus?: number; color?: 'red' | 'blue'; href?: string;
  /** Played clearly better (up) or worse (down) than expected. */
  mark?: 'up' | 'down';
  note?: string;
}) {
  const t = model.teams.get(num);
  const tip = (t ? `${t.name || 'Name not listed'} · EPA ${fmt(t.epa.tot)}` : `Team ${num}`) + (note ? `\n${note}${mark ? (mark === 'up' ? ' · better than expected' : ' · worse than expected') : ''}` : '');
  return (
    <a
      className={`tn ${color ?? ''} ${focus === num ? 'focus' : ''} ${mark ?? ''}`}
      data-tip={tip}
      href={href ?? `/events/${model.ev.season}/${model.ev.code}/team/${num}`}
    >
      {num}
    </a>
  );
}

/** One floating tooltip for every element with data-tip. */
export function Tooltip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  useEffect(() => {
    const over = (e: Event) => {
      const el = (e.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null;
      if (!el) return setTip(null);
      const b = el.getBoundingClientRect();
      setTip({ text: el.dataset.tip!, x: b.left + b.width / 2, y: b.top < 60 ? b.bottom + 8 : b.top - 8, below: b.top < 60 });
    };
    const hide = () => setTip(null);
    document.addEventListener('mouseover', over);
    document.addEventListener('focusin', over);
    document.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('mouseover', over);
      document.removeEventListener('focusin', over);
      document.removeEventListener('scroll', hide, true);
    };
  }, []);
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => setW(ref.current?.offsetWidth ?? 0), [tip?.text]);
  if (!tip) return null;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, tip.x - w / 2));
  return (
    <div ref={ref} className="tooltip" role="tooltip"
      style={{ left, top: tip.y, transform: tip.below ? 'none' : 'translateY(-100%)' }}>
      {tip.text}
    </div>
  );
}

/** Ranking-point dots: filled = earned. */
export function RpDots({ rp, color, names }: { rp: boolean[] | null; color: 'red' | 'blue'; names?: string[] }) {
  if (!rp) return <span className="dots" />;
  return (
    <span className="dots" data-tip={names ? names.map((n, i) => `${n} RP: ${rp[i] ? 'yes' : 'no'}`).join(' · ') : undefined}>
      {rp.map((on, i) => <i key={i} className={`dot ${color} ${on ? 'on' : ''}`} />)}
    </span>
  );
}

/** Win-chance bar. With a focus team: green = that team's alliance. Without: red vs blue. */
export function Odds({ pRed, focusSide }: { pRed: number; focusSide?: 'Red' | 'Blue' }) {
  if (focusSide) {
    const p = focusSide === 'Red' ? pRed : 1 - pRed;
    const pct = Math.round(p * 100);
    return (
      <div className="odds" data-tip={`${pct}% chance this team's alliance wins`}>
        <i className="win" style={{ width: `${p * 100}%` }} />
        <i className="lose" />
        <b className={p >= 0.5 ? 'l' : 'r'}>{pct}%</b>
      </div>
    );
  }
  const pct = Math.round(pRed * 100);
  return (
    <div className="odds rb" data-tip={`Red ${pct}% · Blue ${100 - pct}%`}>
      <i className="red" style={{ width: `${pRed * 100}%` }} />
      <i className="blue" />
      <b className={pRed >= 0.5 ? 'l' : 'r'}>{pRed >= 0.5 ? pct : 100 - pct}%</b>
    </div>
  );
}

export function Spark({ h }: { h: number[] }) {
  if (h.length < 2) return null;
  const lo = Math.min(...h), hi = Math.max(...h), r = hi - lo || 1;
  const pts = h.map((v, i) => `${((i / (h.length - 1)) * 68 + 1).toFixed(1)},${(21 - ((v - lo) / r) * 20).toFixed(1)}`).join(' ');
  return (
    <svg className="spark" viewBox="0 0 70 22" aria-hidden="true">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}
