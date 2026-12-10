"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type { Box, Calib } from "@/lib/types";
import { apply, solveHomography, type Pt } from "@/lib/homography";
import { FIELD } from "@/lib/game";

const CORNER_NAMES = ["Audience-left corner", "Audience-right corner", "Far-right corner", "Far-left corner"];
const RECTS = [
  { key: "red.crop", label: "Red hive: box around the whole hive", color: "#F2555A" },
  { key: "red.up", label: "Red hive: cell opening facing UP now", color: "#F2555A" },
  { key: "red.down", label: "Red hive: the other cell (down now)", color: "#F2555A" },
  { key: "blue.crop", label: "Blue hive: box around the whole hive", color: "#3B9EFF" },
  { key: "blue.up", label: "Blue hive: cell opening facing UP now", color: "#3B9EFF" },
  { key: "blue.down", label: "Blue hive: the other cell (down now)", color: "#3B9EFF" },
] as const;
type RectKey = (typeof RECTS)[number]["key"];

function fromCalib(c: Calib | null): { corners: Pt[]; rects: Partial<Record<RectKey, Box>> } {
  if (!c) return { corners: [], rects: {} };
  return {
    corners: c.corners as Pt[],
    rects: {
      "red.crop": c.hives.red.crop, "red.up": c.hives.red.cells[0], "red.down": c.hives.red.cells[1],
      "blue.crop": c.hives.blue.crop, "blue.up": c.hives.blue.cells[0], "blue.down": c.hives.blue.cells[1],
    },
  };
}

const norm = ([x1, y1, x2, y2]: Box): Box => [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];

/** `onSaved` = embedded in a Record job: no page header, and the job takes over after a save. */
export function Calibrator({ id, width, height, initial, onSaved }: { id: string; width: number; height: number; initial: Calib | null; onSaved?: () => void }) {
  const init = fromCalib(initial);
  const [corners, setCorners] = useState<Pt[]>(init.corners);
  const [rects, setRects] = useState(init.rects);
  const firstMissing = RECTS.findIndex((r) => !init.rects[r.key]);
  // 0-3 corners, 4.. rects, past the end = review
  const [step, setStep] = useState(init.corners.length < 4 ? init.corners.length : firstMissing >= 0 ? 4 + firstMissing : 4 + RECTS.length);
  const [drag, setDrag] = useState<{ start: Pt; cur: Pt } | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const [status, setStatus] = useState<string>("");
  const svg = useRef<SVGSVGElement>(null);

  const toImg = (e: React.PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * width, ((e.clientY - r.top) / r.height) * height];
  };

  let grid: Pt[][] = [];
  if (corners.length === 4) {
    try {
      const H = solveHomography([[0, 0], [FIELD, 0], [FIELD, FIELD], [0, FIELD]], corners);
      for (let i = 0; i <= 6; i++) {
        grid.push([apply(H, [i * 24, 0]), apply(H, [i * 24, FIELD])]);
        grid.push([apply(H, [0, i * 24]), apply(H, [FIELD, i * 24])]);
      }
    } catch { grid = []; }
  }

  const rectStep = step >= 4 && step < 4 + RECTS.length ? RECTS[step - 4] : null;
  const done = corners.length === 4 && RECTS.every((r) => rects[r.key]);

  function down(e: React.PointerEvent) {
    const p = toImg(e);
    const hit = corners.findIndex((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < width / 60);
    if (hit >= 0) { setMoving(hit); (e.target as Element).setPointerCapture?.(e.pointerId); return; }
    if (step < 4) {
      const next = [...corners];
      next[Math.min(step, corners.length)] = p; // redoing corner N keeps the others
      setCorners(next);
      setStep(next.length < 4 ? next.length : 4);
    } else if (rectStep) setDrag({ start: p, cur: p });
  }
  function move(e: React.PointerEvent) {
    const p = toImg(e);
    if (moving != null) setCorners(corners.map((c, i) => (i === moving ? p : c)));
    else if (drag) setDrag({ ...drag, cur: p });
  }
  function up() {
    if (moving != null) setMoving(null);
    if (drag && rectStep) {
      const b = norm([drag.start[0], drag.start[1], drag.cur[0], drag.cur[1]].map(Math.round) as Box);
      if (b[2] - b[0] > 4 && b[3] - b[1] > 4) {
        setRects({ ...rects, [rectStep.key]: b });
        const nextMissing = RECTS.findIndex((r, i) => i > step - 4 && !rects[r.key]);
        setStep(nextMissing >= 0 ? 4 + nextMissing : 4 + RECTS.length);
      }
    }
    setDrag(null);
  }

  async function save() {
    const r = rects as Record<RectKey, Box>;
    const body: Omit<Calib, "camera" | "width" | "height"> = {
      corners: corners.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]),
      hives: {
        red: { crop: r["red.crop"], cells: [r["red.up"], r["red.down"]] },
        blue: { crop: r["blue.crop"], cells: [r["blue.up"], r["blue.down"]] },
      },
    };
    setStatus("Saving…");
    const res = await fetch(`/api/calib/${encodeURIComponent(id)}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    setStatus(res.ok ? (onSaved ? "Saved." : `Saved. kscout process --camera ${id} will use it.`) : `Save failed: ${(await res.json()).error}`);
    if (res.ok) onSaved?.();
  }

  const steps = [...CORNER_NAMES.map((l, i) => ({ label: l, ok: corners.length > i })),
    ...RECTS.map((r) => ({ label: r.label, ok: Boolean(rects[r.key]) }))];

  return (
    <>
      <header className="mb-6">
        {!onSaved && <>
          <Link href="/calibrate" className="text-link text-[12px]">← Calibration</Link>
          <h1 className="num text-[28px] font-medium">{id}</h1>
        </>}
        <p className="text-text-secondary">
          {step < 4 ? `Click the ${CORNER_NAMES[step].toLowerCase()} of the field (tile corner at the wall).`
            : rectStep ? `Drag a box: ${rectStep.label.toLowerCase()}.` : "Check the grid lines sit on the tile seams, then confirm."}
        </p>
      </header>
      <div className="flex flex-wrap gap-5">
        <div className="card overflow-hidden flex-[999_1_560px] min-w-0 h-fit">
          <div className="relative select-none touch-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/frame/${encodeURIComponent(id)}`} alt={`Still frame from camera ${id}`} className="w-full block" draggable={false} />
            <svg ref={svg} viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 w-full h-full cursor-crosshair"
              onPointerDown={down} onPointerMove={move} onPointerUp={up}>
              {grid.map(([a, b], i) => (
                <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#8E75FF" strokeOpacity={0.85} strokeWidth={width / 900} />
              ))}
              {RECTS.map((r) => {
                const b = rects[r.key];
                return b && (
                  <rect key={r.key} x={b[0]} y={b[1]} width={b[2] - b[0]} height={b[3] - b[1]} fill={r.color} fillOpacity={0.08}
                    stroke={r.color} strokeWidth={width / 700} strokeDasharray={r.key.endsWith("down") ? `${width / 200} ${width / 300}` : undefined} />
                );
              })}
              {drag && (
                <rect x={Math.min(drag.start[0], drag.cur[0])} y={Math.min(drag.start[1], drag.cur[1])}
                  width={Math.abs(drag.cur[0] - drag.start[0])} height={Math.abs(drag.cur[1] - drag.start[1])}
                  fill="none" stroke="#F4F3F8" strokeWidth={width / 700} />
              )}
              {corners.map((c, i) => (
                <g key={i}>
                  <circle cx={c[0]} cy={c[1]} r={width / 110} fill="none" stroke="#6E50FF" strokeWidth={width / 500} />
                  <circle cx={c[0]} cy={c[1]} r={width / 300} fill="#F4F3F8" />
                  <text x={c[0] + width / 80} y={c[1] - width / 120} fill="#F4F3F8" fontSize={width / 70} fontFamily="monospace">{i + 1}</text>
                </g>
              ))}
            </svg>
          </div>
        </div>
        <div className="card p-5 flex-[1_1_300px] max-w-[360px] h-fit">
          <h2 className="text-[14px] font-medium mb-3.5">Steps</h2>
          <ol className="space-y-1 mb-5">
            {steps.map((s, i) => (
              <li key={i}>
                <button onClick={() => setStep(i)}
                  className={`w-full text-left min-h-8 py-1.5 px-2 rounded flex items-start gap-2 leading-snug ${step === i ? "bg-selected text-selected-text" : "text-text-body"}`}>
                  <span className={`num w-5 text-[12px] ${s.ok ? "text-done-text" : "text-text-label"}`}>{s.ok ? "✓" : i + 1}</span>
                  {s.label}
                </button>
              </li>
            ))}
          </ol>
          <p className="text-[12px] text-text-label mb-4">Drag a corner handle to fine-tune it. Click a step to redo it.</p>
          <button className="btn btn-primary pressable w-full justify-center" disabled={!done} onClick={save}>
            Confirm calibration
          </button>
          {status && <p className="text-[13px] text-text-secondary mt-3" role="status">{status}</p>}
        </div>
      </div>
    </>
  );
}
