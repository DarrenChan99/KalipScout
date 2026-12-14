'use client';
// Practice charts (spec 013), hand-drawn SVG like the rest of the app. Sized to their box with a ResizeObserver.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AUTO_END, MATCH_END, TELEOP_START, fmt, stats, type Derived } from '@/scout/lib/practice';

const C = { data: '#B5A3FF', pri: '#C7B8FF', bad: '#FF8A3D', lab: '#8A8A93', sec: '#A1A1AA', cb: '#34343B', hair: '#26262C', band: '#2A2440', band2: '#211C33', auto: '#1D1A27', faint: '#3A3A44', inset: '#0E0E10', txt: '#D9D0FF', ink: '#F2F2F4' };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** A volley's balls stacked from the baseline: made first, then missed. */
/** What the field clock reads at match time t (auto counts 0:30 down, teleop 2:00 down). */
const clock = (t: number) => fmt(t < TELEOP_START ? Math.max(0, AUTO_END - t) : MATCH_END - t);

function balls(seq: boolean[]) { return [...seq].sort((a, b) => Number(b) - Number(a)); }

/** Every ball at its true time, shaded tip-to-tip bands with cycle seconds on top, long gaps flagged (D1). */
export function ShotTimeline({ d, from = 0, span = MATCH_END, timed = true, live, height = 170, label = 'Each ball over match time, shaded between tips' }:
  { d: Derived; from?: number; span?: number; timed?: boolean; live?: number; height?: number; label?: string }) {
  const [ref, w] = useWidth();
  const h = height, L = 6, R = 6, top = 32, bot = 26, y0 = h - bot, len = Math.max(1, span - from);
  const x = (t: number) => L + ((t - from) / len) * (w - L - R);
  const r = Math.max(2.6, Math.min(6.5, ((w - L - R) / len) * 1.15)), step = r * 2 + 1.5;
  const out: ReactNode[] = [];
  if (w > 0) {
    if (timed && from < AUTO_END) {
      out.push(<rect key="au" x={x(0)} y={top - 4} width={x(Math.min(AUTO_END, span)) - x(0)} height={y0 - top + 4} fill={C.auto} />);
      out.push(<text key="aut" x={x(Math.min(AUTO_END, span) / 2)} y={top + 12} textAnchor="middle" style={{ fill: C.lab }}>auto</text>);
      if (span > AUTO_END) {
        out.push(<pattern key="hp" id="pr-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="6" fill="#1C1C20" /></pattern>);
        out.push(<rect key="tr" x={x(AUTO_END)} y={top - 4} width={x(TELEOP_START) - x(AUTO_END)} height={y0 - top + 4} fill="url(#pr-hatch)" />);
      }
    }
    let prev = from;
    d.T.forEach((p, i) => {
      const a = x(prev), b = x(p.t);
      out.push(<rect key={`b${i}`} x={a} y={top - 4} width={Math.max(0, b - a)} height={y0 - top + 4} fill={i % 2 ? C.band2 : C.band} fillOpacity={0.55} />);
      out.push(<line key={`l${i}`} x1={b} x2={b} y1={top - 8} y2={y0} stroke={C.pri} strokeWidth={1.5} />);
      if (b - a > 34) out.push(<text key={`c${i}`} x={(a + b) / 2} y={top - 10} textAnchor="middle" className="n" style={{ fill: C.txt }}>{(p.t - prev).toFixed(1)}</text>);
      prev = p.t;
    });
    const s = stats(d, from);
    if (s.med) s.gaps.forEach((g, i) => {
      if (g.g <= s.med! * 1.6 || g.g <= 6) return;
      const a = x(g.a) + r + 2, b = x(g.b) - r - 2;
      if (b - a <= 8) return;
      out.push(<line key={`g${i}`} x1={a} x2={b} y1={y0 - 3} y2={y0 - 3} stroke={C.bad} strokeWidth={2} strokeDasharray="4 3" />);
      if (b - a > 34) out.push(<text key={`gt${i}`} x={(a + b) / 2} y={y0 - 9} textAnchor="middle" className="n" style={{ fill: C.bad }}>{g.g.toFixed(0)}s</text>);
    });
    d.V.forEach((v, j) => balls(v.seq).forEach((m, i) => {
      const cx = x(v.t), cy = y0 - r - 2 - i * step;
      out.push(m ? <circle key={`v${j}-${i}`} cx={cx} cy={cy} r={r} fill={v.short ? C.lab : C.data} />
        : <circle key={`v${j}-${i}`} cx={cx} cy={cy} r={r - 1} fill="none" stroke={C.bad} strokeWidth={1.6} />);
    }));
    out.push(<line key="ax" x1={L} x2={w - R} y1={y0} y2={y0} stroke={C.cb} />);
    const ticks = timed ? (span <= AUTO_END ? [0, 10, 20, 30] : (w < 420 ? [0, 38, 98, 158] : [0, 38, 68, 98, 128, 158]).filter((t) => t >= from))
      : Array.from({ length: Math.floor(span / 30) + 1 }, (_, i) => i * 30);
    ticks.forEach((t) => out.push(<text key={`t${t}`} x={Math.min(w - R - 14, Math.max(L + 12, x(t)))} y={h - 7} textAnchor="middle" className="n">{timed ? clock(t) : fmt(t)}</text>));
    if (live != null) out.push(<line key="pl" x1={x(live)} x2={x(live)} y1={top - 8} y2={y0} stroke={C.ink} strokeWidth={1.5} />);
  }
  return <div ref={ref} className="fig" style={{ height: h }}><svg role="img" aria-label={label}>{out}</svg></div>;
}

export interface PaceRun { name: string; d: Derived; made: number }

/** Balls made piling up over the match: today bright, the best earlier run dashed, the rest faint (D2). */
export function PaceChart({ cur, best, others, height = 300 }: { cur: PaceRun; best: PaceRun | null; others: PaceRun[]; height?: number }) {
  const [ref, w] = useWidth();
  const small = w < 520, h = height, L = small ? 30 : 40, R = small ? 44 : 92, top = 12, bot = 56;
  const x = (t: number) => L + (Math.min(t, MATCH_END) / MATCH_END) * (w - L - R);
  const all = [cur, ...(best ? [best] : []), ...others];
  const ymax = Math.max(8, Math.ceil(Math.max(...all.map((r) => r.made)) / 8) * 8) + 2;
  const y = (v: number) => top + (1 - v / ymax) * (h - top - bot);
  const path = (r: PaceRun) => { let p = `M${x(0)},${y(0)}`, c = 0; r.d.V.forEach((v) => { p += `H${x(v.t)}`; c += v.made; p += `V${y(c)}`; }); return `${p}H${x(MATCH_END)}`; };
  const out: ReactNode[] = [];
  if (w > 0) {
    for (let k = 8; k < ymax; k += 8) {
      out.push(<line key={`g${k}`} x1={L} x2={w - R} y1={y(k)} y2={y(k)} stroke={C.hair} />);
      out.push(<text key={`gl${k}`} x={L - 6} y={y(k) + 4} textAnchor="end" className="n">T{k / 8}</text>);
    }
    out.push(<rect key="tr" x={x(AUTO_END)} y={top} width={x(TELEOP_START) - x(AUTO_END)} height={h - top - bot} fill={C.inset} opacity={0.7} />);
    others.forEach((r, i) => out.push(<path key={`o${i}`} d={path(r)} fill="none" stroke={C.faint} strokeWidth={1.5} />));
    if (best) out.push(<path key="best" d={path(best)} fill="none" stroke={C.sec} strokeWidth={1.8} strokeDasharray="5 4" />);
    out.push(<path key="cur" d={path(cur)} fill="none" stroke={C.pri} strokeWidth={3} />);
    out.push(<text key="lc" x={w - R + 6} y={y(cur.made) + 4} className="n" style={{ fill: C.pri }}>{small ? '' : cur.name} {cur.made}</text>);
    if (best && Math.abs(y(cur.made) - y(best.made)) > 14) out.push(<text key="lb" x={w - R + 6} y={y(best.made) + 4} className="n" style={{ fill: C.sec }}>{small ? '' : 'best'} {best.made}</text>);
    out.push(<line key="fl" x1={x(MATCH_END - 60)} x2={x(MATCH_END - 60)} y1={top} y2={h - bot} stroke={C.cb} strokeDasharray="2 3" />);
    out.push(<line key="ax" x1={L} x2={w - R} y1={h - bot} y2={h - bot} stroke={C.cb} />);
    const rr = Math.max(2.2, Math.min(3.6, ((w - L - R) / MATCH_END) * 0.9));
    cur.d.V.forEach((v, j) => balls(v.seq).forEach((m, i) => {
      const cy = h - bot + 8 + i * (rr * 2 + 1);
      out.push(m ? <circle key={`d${j}-${i}`} cx={x(v.t)} cy={cy} r={rr} fill={C.data} /> : <circle key={`d${j}-${i}`} cx={x(v.t)} cy={cy} r={rr - 0.8} fill="none" stroke={C.bad} strokeWidth={1.3} />);
    }));
    (small ? [0, 38, 98, 158] : [0, 38, 68, 98, 128, 158]).forEach((t) => out.push(<text key={`t${t}`} x={Math.min(w - R - 10, Math.max(L + 10, x(t)))} y={h - 4} textAnchor="middle" className="n">{clock(t)}</text>));
  }
  return <div ref={ref} className="fig" style={{ height: h }}><svg role="img" aria-label="Balls made over the match, this run against earlier runs">{out}</svg></div>;
}

/** One run's volleys as thin bars over the match, tips as lines (run list). */
export function ShotStrip({ d, name, span = MATCH_END }: { d: Derived; name: string; span?: number }) {
  const W = 220, H = 26, x = (t: number) => 3 + (Math.min(t, span) / span) * (W - 6);
  return (
    <svg className="strip" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${name}: volleys over the match`}>
      {span > AUTO_END && <rect x={x(AUTO_END)} width={x(TELEOP_START) - x(AUTO_END)} height={H} fill={C.inset} />}
      {d.T.map((p, i) => <line key={`t${i}`} x1={x(p.t)} x2={x(p.t)} y1={0} y2={H} stroke={C.pri} strokeWidth={1} opacity={0.7} />)}
      {d.V.map((v, i) => (
        <g key={i}>
          <rect x={x(v.t) - 1.5} y={H - 2 - v.shot * 4} width={3} height={v.shot * 4} fill={C.bad} opacity={0.75} />
          <rect x={x(v.t) - 1.5} y={H - 2 - v.made * 4} width={3} height={v.made * 4} fill={C.data} />
        </g>
      ))}
    </svg>
  );
}
