// Chart kit, ported from Darren's kscout dashboard (DESIGN.md "Charts"). Hand-drawn SVG/CSS.
import { swingWord } from '../lib/model';
import type { ReactNode } from 'react';

const pct0 = (p: number) => `${Math.round(p * 100)}%`;

/** Win-prob split: red share left, blue right. The favorite is full strength. */
export function SplitBar({ pRed, height = 8, labels = false }: { pRed: number; height?: number; labels?: boolean }) {
  const r = Math.min(Math.max(pRed, 0.02), 0.98);
  return (
    <div className="splitwrap">
      {labels && (
        <div className="splitlabels num">
          <span className={pRed >= 0.5 ? 'lead' : ''}>{pct0(pRed)}</span>
          <span className={pRed < 0.5 ? 'lead' : ''}>{pct0(1 - pRed)}</span>
        </div>
      )}
      <div className="split" style={{ height }} role="img" aria-label={`Red ${pct0(pRed)}, blue ${pct0(1 - pRed)}`}>
        <i style={{ width: `${r * 100}%`, background: 'var(--red)', opacity: pRed >= 0.5 ? 1 : 0.55 }} />
        <i style={{ flex: 1, background: 'var(--blue)', opacity: pRed < 0.5 ? 1 : 0.55 }} />
      </div>
    </div>
  );
}

/** Auto + teleop + endgame on a shared scale `max`. */
export function StackBar({ auto, tele, eg, max, height = 8 }: { auto: number; tele: number; eg: number; max: number; height?: number }) {
  const parts = [[auto, 'var(--lavender)'], [tele, 'var(--data)'], [eg, 'var(--data-deep)']] as const;
  return (
    <div className="stack" style={{ height }} role="img"
      aria-label={`Auto ${auto.toFixed(0)}, teleop ${tele.toFixed(0)}, endgame ${eg.toFixed(0)}`}>
      {parts.map(([v, c], i) => v > 0 && <i key={i} style={{ width: `${(v / (max || 1)) * 100}%`, background: c }} />)}
    </div>
  );
}

export function StackLegend() {
  return (
    <span className="stacklegend label">
      <span><i className="sq" style={{ background: 'var(--lavender)' }} />Auto</span>
      <span><i className="sq" style={{ background: 'var(--data)' }} />Teleop</span>
      <span><i className="sq" style={{ background: 'var(--data-deep)' }} />Endgame</span>
    </span>
  );
}

/** Thin magnitude bar 0..1 with the number. */
export function ProbBar({ p, width = 64 }: { p: number; width?: number }) {
  return (
    <span className="probbar">
      <span className="track" style={{ width }}><i style={{ width: `${Math.max(p, 0.015) * 100}%` }} /></span>
      <span className="num">{p < 0.01 ? '<1%' : pct0(p)}</span>
    </span>
  );
}

/** A team's alliance scores in played matches, shared scale. */
export function MiniCols({ values, max, h = 20 }: { values: number[]; max: number; h?: number }) {
  if (!values.length) return <span className="label">–</span>;
  const v = values.slice(-8), bw = 6, gap = 3;
  return (
    <svg width={v.length * (bw + gap) - gap} height={h} role="img" aria-label={`Alliance scores: ${values.join(', ')}`}>
      {v.map((x, i) => {
        const bh = Math.max(2, (x / (max || 1)) * h);
        return <rect key={i} x={i * (bw + gap)} y={h - bh} width={bw} height={bh} rx={2} fill="var(--data)" />;
      })}
    </svg>
  );
}

/** Rank change: ▲ green / ▼ orange, sign always shown. */
export function Delta({ from, to }: { from: number | null; to: number }) {
  if (from == null) return <span className="label">new</span>;
  const d = Math.round(from - to);
  if (d === 0) return <span className="num delta neutral">±0</span>;
  return d > 0 ? <span className="num delta good">▲{d}</span> : <span className="num delta bad">▼{-d}</span>;
}

// EPA colour: where a team sits among the teams it is compared with, from red (bottom) through amber and
// green to blue and purple (the very top). Light tints, so the number reads on the dark cards.
const STOPS: [number, [number, number, number]][] = [
  [0, [248, 113, 113]],   // red
  [0.25, [251, 191, 36]], // amber
  [0.5, [74, 222, 128]],  // green
  [0.78, [96, 165, 250]], // blue
  [1, [192, 132, 252]],   // purple
];
/** Colour for a percentile, 0 = worst, 100 = best. */
export function epaColor(pct: number) {
  const p = Math.min(1, Math.max(0, pct / 100));
  let i = 1;
  while (i < STOPS.length - 1 && p > STOPS[i][0]) i++;
  const [p0, c0] = STOPS[i - 1], [p1, c1] = STOPS[i], k = (p - p0) / (p1 - p0 || 1);
  return `rgb(${c0.map((v, j) => Math.round(v + (c1[j] - v) * k)).join(' ')})`;
}
const topWord = (pct: number) => `top ${Math.max(1, Math.round(100 - pct))}%`;
/** A number highlighted in its EPA colour. `pct` 0–100; `of` says what it is ranked against, for the tooltip. */
export function EpaNum({ value, pct, of = 'at this event', className = '' }: { value: ReactNode; pct?: number | null; of?: string; className?: string }) {
  if (pct == null) return <span className={className}>{value}</span>;
  const c = epaColor(pct);
  return <span className={`epahl ${className}`} style={{ color: c, background: `color-mix(in oklab, ${c} 14%, transparent)` }} data-tip={`${topWord(pct)} ${of}`}>{value}</span>;
}

const pdf = (x: number, m: number, s: number) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));

/** Two predicted score distributions, N(mean, sd), one x axis. */
export function Gaussians({ red, blue, width = 640, height = 180 }: {
  red: { mean: number; sd: number }; blue: { mean: number; sd: number }; width?: number; height?: number;
}) {
  const padB = 22, padT = 26, padX = 16;
  const lo = Math.max(0, Math.min(red.mean - 3 * red.sd, blue.mean - 3 * blue.sd));
  const hi = Math.max(red.mean + 3 * red.sd, blue.mean + 3 * blue.sd, lo + 10);
  const peak = Math.max(pdf(red.mean, red.mean, red.sd), pdf(blue.mean, blue.mean, blue.sd));
  const X = (v: number) => padX + ((v - lo) / (hi - lo)) * (width - 2 * padX);
  const Y = (d: number) => padT + (1 - d / peak) * (height - padT - padB);
  const curve = (g: { mean: number; sd: number }) => {
    const pts = Array.from({ length: 81 }, (_, i) => lo + ((hi - lo) * i) / 80).map((x) => `${X(x).toFixed(1)},${Y(pdf(x, g.mean, g.sd)).toFixed(1)}`);
    return { line: pts.join(' '), area: `${X(lo)},${height - padB} ${pts.join(' ')} ${X(hi)},${height - padB}` };
  };
  const step = hi - lo > 200 ? 50 : hi - lo > 80 ? 25 : 10;
  const ticks = Array.from({ length: Math.floor(hi / step) + 1 }, (_, i) => i * step).filter((t) => t >= lo);
  const sides = ([['red', red], ['blue', blue]] as const).slice().sort((a, b) => a[1].mean - b[1].mean);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="gauss" role="img"
      aria-label={`Predicted scores: red ${red.mean.toFixed(0)} ± ${red.sd.toFixed(0)}, blue ${blue.mean.toFixed(0)} ± ${blue.sd.toFixed(0)}`}>
      <line x1={padX} x2={width - padX} y1={height - padB} y2={height - padB} stroke="var(--divider)" />
      {ticks.map((t) => (
        <text key={t} x={X(t)} y={height - 6} textAnchor="middle" fontSize={11} fill="var(--text-label)" fontFamily="var(--mono)">{t}</text>
      ))}
      {sides.map(([a, g]) => {
        const c = curve(g);
        return (
          <g key={a}>
            <polygon points={c.area} fill={`var(--${a})`} fillOpacity={0.12} />
            <polyline points={c.line} fill="none" stroke={`var(--${a})`} strokeWidth={2} strokeLinejoin="round" />
            <line x1={X(g.mean)} x2={X(g.mean)} y1={Y(pdf(g.mean, g.mean, g.sd))} y2={height - padB} stroke={`var(--${a})`} strokeWidth={1} strokeDasharray="2 3" />
          </g>
        );
      })}
      {sides.map(([a, g], i) => (
        <text key={a} x={X(g.mean)} y={Y(pdf(g.mean, g.mean, g.sd)) - 8} textAnchor={i === 0 ? 'end' : 'start'}
          fontSize={12} fill="var(--text)" fontFamily="var(--mono)">
          {a === 'red' ? 'Red' : 'Blue'} {g.mean.toFixed(0)} ± {g.sd.toFixed(0)}
        </text>
      ))}
    </svg>
  );
}

export function Stat({ label, value, sub, tip }: { label: string; value: ReactNode; sub?: ReactNode; tip?: string }) {
  return (
    <div className="card stat" data-tip={tip}>
      <div className="label">{label}</div>
      <div className="statval num">{value}</div>
      {sub && <div className="statsub">{sub}</div>}
    </div>
  );
}

/** How erratic a team's scores are: ± points match to match, and Steady / Mixed / Erratic against this event. */
export function Swing({ swing, all, n, compact = false }: { swing: number | null; all: (number | null)[]; n: number; compact?: boolean }) {
  if (swing == null) return <span className="label" data-tip="Needs 3 played matches">–</span>;
  const w = swingWord(swing, all);
  const tone = w?.word === 'Steady' ? 'var(--good)' : w?.word === 'Erratic' ? 'var(--bad)' : 'var(--text-secondary)';
  const tip = `What this team adds swings about ±${swing.toFixed(1)} points from match to match (over ${n} matches: alliance score minus partners' EPAs).`
    + (w ? ` ${w.word === 'Steady' ? 'Steadier' : w.word === 'Erratic' ? 'More erratic' : 'About as steady as'} ${w.word === 'Mixed' ? 'most teams' : `than ${Math.round(100 * (w.word === 'Steady' ? 1 - w.below : w.below))}% of teams`} here.` : '');
  return (
    <span className="swing" data-tip={tip}>
      <span className="num">±{swing.toFixed(1)}</span>
      {w && !compact && <span className="swingword" style={{ color: tone }}>{w.word}</span>}
      {w && compact && <span className="swingdot" style={{ background: tone }} aria-label={w.word} />}
    </span>
  );
}
