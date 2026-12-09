// Chart kit (DESIGN.md "Charts"). Hand-drawn SVG/CSS, values in text ink, never series color.
import type { Tier } from "@/lib/fixtures/event";

const pct0 = (p: number) => `${Math.round(p * 100)}%`;

/** Win-prob split: red share left, blue right. */
export function SplitBar({ pRed, height = 8, labels = false }: { pRed: number; height?: number; labels?: boolean }) {
  const r = Math.min(Math.max(pRed, 0.02), 0.98);
  return (
    <div className="w-full">
      {labels && (
        <div className="flex justify-between text-[12px] mb-1.5 num">
          <span className={pRed >= 0.5 ? "text-text font-medium" : "text-text-secondary"}>{pct0(pRed)}</span>
          <span className={pRed < 0.5 ? "text-text font-medium" : "text-text-secondary"}>{pct0(1 - pRed)}</span>
        </div>
      )}
      <div className="flex gap-[2px]" style={{ height }} role="img" aria-label={`Red ${pct0(pRed)}, blue ${pct0(1 - pRed)}`}>
        <div className="rounded-l-full" style={{ width: `${r * 100}%`, background: "var(--color-red)", opacity: pRed >= 0.5 ? 1 : 0.55 }} />
        <div className="rounded-r-full flex-1" style={{ background: "var(--color-blue)", opacity: pRed < 0.5 ? 1 : 0.55 }} />
      </div>
    </div>
  );
}

/** Auto + teleop on a shared scale `max`. */
export function StackBar({ auto, teleop, max, height = 8 }: { auto: number; teleop: number; max: number; height?: number }) {
  const a = Math.max(auto, 0), t = Math.max(teleop, 0);
  return (
    <div className="flex gap-[2px] w-full" style={{ height }} role="img"
      aria-label={`Auto ${a.toFixed(0)}, teleop ${t.toFixed(0)}`}>
      <div className="rounded-l-[3px]" style={{ width: `${(a / max) * 100}%`, background: "var(--color-lavender)" }} />
      <div className="rounded-r-[3px]" style={{ width: `${(t / max) * 100}%`, background: "var(--color-data)" }} />
    </div>
  );
}

export function StackLegend() {
  return (
    <span className="inline-flex gap-3 label">
      <span><span className="sq" style={{ background: "var(--color-lavender)" }} />Auto</span>
      <span><span className="sq" style={{ background: "var(--color-data)" }} />Teleop</span>
    </span>
  );
}

/** Thin magnitude bar 0..1 with the number. */
export function ProbBar({ p, width = 64 }: { p: number; width?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-[6px] rounded-full bg-inset overflow-hidden" style={{ width }}>
        <span className="block h-full rounded-full bg-data" style={{ width: `${Math.max(p, 0.015) * 100}%` }} />
      </span>
      <span className="num text-[13px] w-9 text-right">{p < 0.01 ? "<1%" : pct0(p)}</span>
    </span>
  );
}

/** A team's alliance scores in played matches, shared scale. */
export function MiniCols({ values, max, w = 44, h = 20 }: { values: number[]; max: number; w?: number; h?: number }) {
  if (!values.length) return <span className="label">—</span>;
  const bw = 6, gap = 3;
  return (
    <svg width={w} height={h} role="img" aria-label={`Alliance scores: ${values.join(", ")}`}>
      {values.map((v, i) => {
        const bh = Math.max(2, (v / max) * h);
        return <rect key={i} x={i * (bw + gap)} y={h - bh} width={bw} height={bh} rx={2} fill="var(--color-data)" />;
      })}
    </svg>
  );
}

/** Rank change: ▲ good green / ▼ bad orange, sign always shown. */
export function Delta({ from, to }: { from: number | null; to: number }) {
  if (from == null) return <span className="label">new</span>;
  const d = Math.round(from - to);
  if (d === 0) return <span className="num text-[12px] text-neutral">±0</span>;
  return d > 0
    ? <span className="num text-[12px] text-good">▲{d}</span>
    : <span className="num text-[12px] text-bad">▼{-d}</span>;
}

const TIER_VAR: Record<Tier, string> = {
  Elite: "var(--color-tier-elite)", Strong: "var(--color-tier-strong)",
  Average: "var(--color-tier-average)", Developing: "var(--color-tier-developing)",
};
// Elite crown, Strong bolt, Average dot, Developing sprout (24px grid, tinted by tier ramp)
const TIER_ICON: Record<Tier, React.ReactNode> = {
  Elite: <path d="M3 8l4.5 4L12 4.5 16.5 12 21 8l-2 11H5Z" />,
  Strong: <path d="M13.5 2 4 14h7l-1.5 8L19 10h-7Z" />,
  Average: <circle cx="12" cy="12" r="5" />,
  Developing: <path d="M12 21v-9M12 12C12 8 9 6 4 6c0 4 3 6 8 6M12 10c0-3 2.5-5 7-5 0 3.5-2.5 5-7 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
};
export function TierPill({ tier }: { tier: Tier }) {
  return (
    <span className="inline-flex items-center gap-1 h-5 pl-1.5 pr-2 rounded-full text-[11px] font-medium text-text-secondary"
      style={{ boxShadow: "inset 0 0 0 1px var(--color-control-border)" }}>
      <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden fill="currentColor" style={{ color: TIER_VAR[tier] }}>{TIER_ICON[tier]}</svg>{tier}
    </span>
  );
}

export function TeamChip({ n, alliance, name }: { n: number; alliance: "red" | "blue"; name?: string }) {
  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      <span className="w-[3px] h-4 rounded-full shrink-0" style={{ background: `var(--color-${alliance})` }} />
      <span className="num font-medium">{n}</span>
      {name && <span className="text-text-secondary truncate">{name}</span>}
    </span>
  );
}

const pdf = (x: number, m: number, s: number) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));

/** Two predicted score distributions, N(mean, sd), one x axis. */
export function Gaussians({ red, blue, width = 640, height = 180 }: {
  red: { mean: number; sd: number }; blue: { mean: number; sd: number }; width?: number; height?: number;
}) {
  const padB = 22, padT = 26, padX = 16;
  const lo = Math.max(0, Math.min(red.mean - 3 * red.sd, blue.mean - 3 * blue.sd));
  const hi = Math.max(red.mean + 3 * red.sd, blue.mean + 3 * blue.sd);
  const peak = Math.max(pdf(red.mean, red.mean, red.sd), pdf(blue.mean, blue.mean, blue.sd));
  const X = (v: number) => padX + ((v - lo) / (hi - lo)) * (width - 2 * padX);
  const Yp = (d: number) => padT + (1 - d / peak) * (height - padT - padB);
  const curve = (g: { mean: number; sd: number }) => {
    const pts = Array.from({ length: 81 }, (_, i) => lo + ((hi - lo) * i) / 80).map((x) => `${X(x).toFixed(1)},${Yp(pdf(x, g.mean, g.sd)).toFixed(1)}`);
    return { line: pts.join(" "), area: `${X(lo)},${height - padB} ${pts.join(" ")} ${X(hi)},${height - padB}` };
  };
  const step = hi - lo > 200 ? 50 : 25;
  const ticks = Array.from({ length: Math.floor(hi / step) + 1 }, (_, i) => i * step).filter((t) => t >= lo);
  const sides = ([["red", red], ["blue", blue]] as const).slice().sort((a, b) => a[1].mean - b[1].mean);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img"
      aria-label={`Predicted scores: red ${red.mean.toFixed(0)} ± ${red.sd.toFixed(0)}, blue ${blue.mean.toFixed(0)} ± ${blue.sd.toFixed(0)}`}>
      <line x1={padX} x2={width - padX} y1={height - padB} y2={height - padB} stroke="var(--color-divider)" />
      {ticks.map((t) => (
        <text key={t} x={X(t)} y={height - 6} textAnchor="middle" fontSize={11} fill="var(--color-text-label)" fontFamily="var(--font-mono)">{t}</text>
      ))}
      {sides.map(([a, g]) => {
        const c = curve(g);
        return (
          <g key={a}>
            <polygon points={c.area} fill={`var(--color-${a})`} fillOpacity={0.12} />
            <polyline points={c.line} fill="none" stroke={`var(--color-${a})`} strokeWidth={2} strokeLinejoin="round" />
            <line x1={X(g.mean)} x2={X(g.mean)} y1={Yp(pdf(g.mean, g.mean, g.sd))} y2={height - padB} stroke={`var(--color-${a})`} strokeWidth={1} strokeDasharray="2 3" />
          </g>
        );
      })}
      {sides.map(([a, g], i) => (
        <text key={a} x={X(g.mean)} y={Yp(pdf(g.mean, g.mean, g.sd)) - 8} textAnchor={i === 0 ? "end" : "start"}
          fontSize={12} fill="var(--color-text)" fontFamily="var(--font-mono)">
          {a === "red" ? "Red" : "Blue"} {g.mean.toFixed(0)} ± {g.sd.toFixed(0)}
        </text>
      ))}
    </svg>
  );
}
