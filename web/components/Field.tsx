// Field panel (DESIGN.md "signature"). Drawn in field inches; audience at the bottom, red on the left.
import { FIELD, LOADING_ZONE } from "@/lib/game";

export type FieldPath = { pts: [number, number][]; color?: string; dashed?: boolean; opacity?: number; start?: false };
export type FieldMarker = { x: number; y: number; label: string; alliance: "red" | "blue"; low?: boolean; faded?: boolean };
export type FieldDot = { x: number; y: number; color: string; filled: boolean; title: string; r?: number };

const Y = (y: number) => FIELD - y;
// Hive blocks from DESIGN.md's field panel (48x105 px at 2.22 px/in).
const HIVES = { red: { x: 43.2 }, blue: { x: 67.5 } } as const;
const HIVE_W = 21.6, HIVE_H = 47.3, HIVE_Y = 49;

export function Field({
  paths = [], markers = [], dots = [], size = 320,
}: { paths?: FieldPath[]; markers?: FieldMarker[]; dots?: FieldDot[]; size?: number }) {
  return (
    <svg viewBox={`-2 -2 ${FIELD + 4} ${FIELD + 4}`} width={size} height={size} role="img"
      aria-label="Field map, audience at the bottom" className="max-w-full h-auto overflow-visible">
      <rect x={0} y={0} width={FIELD} height={FIELD} fill="var(--color-field)" stroke="var(--color-field-ring)" strokeWidth={0.8} />
      {[1, 2, 3, 4, 5].map((i) => (
        <g key={i} stroke="var(--color-field-line)" strokeWidth={0.25}>
          <line x1={i * 24} y1={0} x2={i * 24} y2={FIELD} />
          <line x1={0} y1={i * 24} x2={FIELD} y2={i * 24} />
        </g>
      ))}
      {(["red", "blue"] as const).map((a) => {
        const [x0, y0, x1, y1] = LOADING_ZONE[a];
        return (
          <g key={a}>
            <rect x={x0} y={Y(y1)} width={x1 - x0} height={y1 - y0} fill={`var(--color-${a})`} fillOpacity={0.14} />
            <rect x={HIVES[a].x} y={Y(HIVE_Y + HIVE_H)} width={HIVE_W} height={HIVE_H} rx={2}
              fill={`var(--color-${a})`} fillOpacity={0.1} stroke={`var(--color-${a})`} strokeWidth={0.7} />
          </g>
        );
      })}
      {paths.map((p, i) => (
        <polyline key={i} points={p.pts.map(([x, y]) => `${x},${Y(y)}`).join(" ")} fill="none"
          stroke={p.color ?? "var(--color-data)"} strokeWidth={1.35} strokeOpacity={p.opacity ?? 1}
          strokeDasharray={p.dashed ? "3 2" : undefined} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      {paths.map((p, i) => p.start !== false && p.pts[0] && (
        <circle key={`s${i}`} cx={p.pts[0][0]} cy={Y(p.pts[0][1])} r={1.6} fill="var(--color-text)" opacity={p.opacity ?? 1} />
      ))}
      {dots.map((d, i) => (
        <circle key={`d${i}`} cx={d.x} cy={Y(d.y)} r={d.r ?? 1.8} fill={d.filled ? d.color : "none"} fillOpacity={d.r ? 0.25 : 1} stroke={d.color} strokeWidth={0.6}>
          <title>{d.title}</title>
        </circle>
      ))}
      {markers.map((m) => (
        <g key={m.label} transform={`translate(${m.x - 9},${Y(m.y) - 9})`} >
          <rect width={18} height={18} rx={3} opacity={m.faded ? 0.4 : 1}
            fill={m.low ? "var(--color-review)" : `var(--color-${m.alliance})`} />
          <text x={9} y={12} textAnchor="middle" fontSize={Math.min(5.5, 25 / m.label.length)} fontWeight={500} fontFamily="var(--font-mono)"
            fill={m.faded ? "#fff" : m.low ? "var(--color-on-review)" : m.alliance === "blue" ? "var(--color-on-blue)" : "#fff"}>
            {m.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
