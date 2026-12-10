"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Alliance, Box, Calib } from "@/lib/types";
import { apply, solveHomography, type Pt } from "@/lib/homography";
import { FIELD } from "@/lib/game";
import { HANDLES, autoCrop, visibleShare, bigEnough, clampBox, handleAt, hiveZone, inBox, moveBox, norm, resizeBox, same, type Handle } from "@/lib/calib";

const CORNER_NAMES = ["Audience-left corner", "Audience-right corner", "Far-right corner", "Far-left corner"];
const COLOR: Record<Alliance, string> = { red: "#F2555A", blue: "#3B9EFF" };
const SIDES = ["red", "blue"] as const;
const CELLS = [
  { key: "red.up", label: "Red hive: cell facing up" },
  { key: "red.down", label: "Red hive: cell facing down" },
  { key: "blue.up", label: "Blue hive: cell facing up" },
  { key: "blue.down", label: "Blue hive: cell facing down" },
] as const;
type CellKey = (typeof CELLS)[number]["key"];
type RectKey = CellKey | `${Alliance}.crop`;
type Rects = Partial<Record<RectKey, Box>>; // a .crop here is a hand-edited one; otherwise it follows the cells
type Doc = { corners: Pt[]; rects: Rects };
/** What's being edited: a field corner (0-3), a box, or nothing (review). */
type Sel = number | RectKey | null;
type Drag = { from: Pt; before: Doc; box?: Box; moved: boolean } & (
  | { mode: "corner"; i: number; off: Pt } | { mode: "draw" | "move"; key: RectKey } | { mode: "resize"; key: RectKey; handle: Handle }
  | { mode: "pick"; key: RectKey });

const sideOf = (k: RectKey) => k.split(".")[0] as Alliance;

function cropOf(rects: Rects, side: Alliance, w: number, h: number): Box | undefined {
  const up = rects[`${side}.up`], down = rects[`${side}.down`];
  return rects[`${side}.crop`] ?? (up && down ? autoCrop(up, down, w, h) : undefined);
}

function fromCalib(c: Calib | null, w: number, h: number): Doc {
  if (!c) return { corners: [], rects: {} };
  const rects: Rects = {};
  for (const s of SIDES) {
    const { crop, cells: [up, down] } = c.hives[s];
    rects[`${s}.up`] = up;
    rects[`${s}.down`] = down;
    if (!same(crop, autoCrop(up, down, w, h))) rects[`${s}.crop`] = crop;
  }
  return { corners: c.corners as Pt[], rects };
}

/** The first thing still missing, or null when everything is placed. */
const firstMissing = (d: Doc): Sel => (d.corners.length < 4 ? d.corners.length : CELLS.find((c) => !d.rects[c.key])?.key ?? null);

/** `onSaved` = embedded in a Record job: no page header, and the job takes over after a save. */
export function Calibrator({ id, width, height, initial, onSaved, onCancel }: {
  id: string; width: number; height: number; initial: Calib | null; onSaved?: () => void; onCancel?: () => void;
}) {
  const [doc, setDoc] = useState<Doc>(() => fromCalib(initial, width, height));
  const [history, setHistory] = useState<Doc[]>([]);
  const [sel, setSel] = useState<Sel>(() => firstMissing(doc));
  const [drag, setDrag] = useState<Drag | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const { corners, rects } = doc;
  const src = `/api/frame/${encodeURIComponent(id)}`;

  // Near field corners are often below the frame at low camera angles, so there's a margin around the picture to put
  // them in. Frozen while dragging: a view that rescales under the pointer is unusable.
  // While a corner is still missing the margin is wide (40%): from a low tripod the near corners are far below the frame.
  const pad = Math.round(width * (corners.length < 4 ? 0.4 : 0.06));
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  const fit: Box = [Math.min(0, ...xs) - pad, Math.min(0, ...ys) - pad, Math.max(width, ...xs) + pad, Math.max(height, ...ys) + pad];
  const [view, setView] = useState<Box>(fit);
  if (!drag && !same(view, fit)) setView(fit);

  // One screen pixel in image pixels, so handles are thumb-sized on a phone and still precise on a laptop.
  const [px, setPx] = useState(width / 900);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { if (el.clientWidth) setPx((view[2] - view[0]) / el.clientWidth); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  function commit(next: Doc, before: Doc = doc) {
    setHistory((h) => [...h, before]);
    setDoc(next);
    setStatus("");
  }
  const undo = useCallback(() => {
    const last = history.at(-1);
    if (!last || drag) return;
    setDoc(last);
    setHistory(history.slice(0, -1));
    setSel(firstMissing(last));
    setStatus("");
  }, [history, drag]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [undo]);

  const boxOf = (k: RectKey): Box | undefined => (k.endsWith(".crop") ? cropOf(rects, sideOf(k), width, height) : rects[k]);

  function toImg(e: React.PointerEvent): Pt {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  }

  function down(e: React.PointerEvent) {
    if (drag || e.button !== 0) return;
    const p = toImg(e), reach = (e.pointerType === "touch" ? 24 : 12) * px, base = { from: p, before: doc, moved: false };
    const near = (q: Pt) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= reach;
    svg.current!.setPointerCapture(e.pointerId);
    setCursor(p);

    // The selected box's own handles win, then field corners, then the selected box's body. The hives overlap in the
    // picture, so other boxes are only picked by a click that doesn't drag.
    const cur = typeof sel === "string" ? boxOf(sel) : undefined;
    const handle = cur && HANDLES.find((h) => near(handleAt(cur, h)));
    if (cur && handle) return setDrag({ ...base, mode: "resize", key: sel as RectKey, handle, box: cur });
    const c = corners.findIndex(near);
    if (c >= 0 && !(typeof sel === "string" && !cur)) {
      setSel(c);
      return setDrag({ ...base, mode: "corner", i: c, off: [corners[c][0] - p[0], corners[c][1] - p[1]] });
    }
    if (typeof sel === "number") {
      const i = Math.min(sel, corners.length);
      const next = [...corners];
      next[i] = p;
      setDoc({ ...doc, corners: next });
      return setDrag({ ...base, mode: "corner", i, off: [0, 0], moved: true });
    }
    if (sel && cur && inBox(p, cur)) return setDrag({ ...base, mode: "move", key: sel, box: cur });
    if (sel) return setDrag({ ...base, mode: "draw", key: sel });
    const hit = pickAt(p);
    if (hit) { setSel(hit); setDrag({ ...base, mode: "pick", key: hit }); }
  }

  /** Smallest box under p, so a cell wins over the hive around it. */
  function pickAt(p: Pt): RectKey | undefined {
    const keys: RectKey[] = [...CELLS.map((c) => c.key), ...SIDES.map((s) => `${s}.crop` as const)];
    const area = (b: Box) => (b[2] - b[0]) * (b[3] - b[1]);
    return keys.filter((k) => { const b = boxOf(k); return b && inBox(p, b); }).sort((a, b) => area(boxOf(a)!) - area(boxOf(b)!))[0];
  }

  function move(e: React.PointerEvent) {
    const p = toImg(e);
    setCursor(p);
    if (!drag || drag.mode === "pick") return;
    const moved = drag.moved || Math.hypot(p[0] - drag.from[0], p[1] - drag.from[1]) > 3 * px;
    if (!moved) return;
    if (!drag.moved) setDrag({ ...drag, moved });
    if (drag.mode === "corner") {
      const at: Pt = [p[0] + drag.off[0], p[1] + drag.off[1]];
      return setDoc({ ...doc, corners: doc.corners.map((c, i) => (i === drag.i ? at : c)) });
    }
    const box = drag.mode === "resize" ? resizeBox(drag.box!, drag.handle, p, width, height)
      : drag.mode === "move" ? moveBox(drag.box!, p[0] - drag.from[0], p[1] - drag.from[1], width, height)
      : clampBox(norm([...drag.from, ...p]), width, height);
    setDoc({ ...doc, rects: { ...doc.rects, [drag.key]: box } });
  }

  function up() {
    if (!drag) return;
    setDrag(null);
    if (drag.mode === "pick") return;
    if (!drag.moved) { // a click, not a drag: pick whatever is there, but never lose an unfinished step
      const hit = drag.mode !== "corner" && boxOf(drag.key) ? pickAt(drag.from) : undefined;
      if (hit) setSel(hit);
      return;
    }
    if (drag.mode !== "corner" && !bigEnough(doc.rects[drag.key] ?? [0, 0, 0, 0])) return setDoc(drag.before);
    commit(doc, drag.before);
    const wasNew = drag.mode === "corner" ? drag.i >= drag.before.corners.length : drag.mode === "draw" && !drag.before.rects[drag.key];
    if (wasNew) setSel(firstMissing(doc)); // placing something new moves on; adjusting stays put
  }

  /** Pointer lost (a scroll, an alert, a second finger): put things back rather than leave a drag stuck to the cursor. */
  function cancel() {
    if (!drag) return;
    setDoc(drag.before);
    setDrag(null);
  }

  function nudge(e: React.KeyboardEvent) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || sel === null || drag) return;
    const [dx, dy] = d.map((v) => v * (e.shiftKey ? 10 : 1));
    if (typeof sel === "number") {
      if (!corners[sel]) return;
      commit({ ...doc, corners: corners.map((c, i) => (i === sel ? [c[0] + dx, c[1] + dy] : c)) });
    } else {
      const b = boxOf(sel);
      if (!b) return;
      commit({ ...doc, rects: { ...rects, [sel]: moveBox(b, dx, dy, width, height) } });
    }
    e.preventDefault();
  }

  let grid: Pt[][] = [], gridBad = false, share: number | null = null;
  if (corners.length === 4) {
    try {
      const H = solveHomography([[0, 0], [FIELD, 0], [FIELD, FIELD], [0, FIELD]], corners);
      for (let i = 0; i <= 6; i++) {
        grid.push([apply(H, [i * 24, 0]), apply(H, [i * 24, FIELD])]);
        grid.push([apply(H, [0, i * 24]), apply(H, [FIELD, i * 24])]);
      }
      share = visibleShare(H, width, height, FIELD);
    } catch { grid = []; gridBad = true; }
    // Corners in ring order make a convex quad: every turn goes the same way. Crossed = clicked out of order.
    const turn = corners.map((a, i) => {
      const b = corners[(i + 1) % 4], c = corners[(i + 2) % 4];
      return Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]));
    });
    gridBad ||= turn.some((t) => t === 0 || t !== turn[0]);
  }

  const missing = firstMissing(doc);
  const blocked = gridBad ? "The field corners are crossed or in a line. Check their order: 1 to 4 should go around the field." : null;
  // Warnings only: low side cameras really do put a corner below the frame and one hive in front of the other.
  const warnings: string[] = [];
  const outside = corners.flatMap(([x, y], i) => (x < 0 || y < 0 || x > width || y > height ? [i + 1] : []));
  if (outside.length) warnings.push(`Corner ${outside.join(", ")} is outside the picture. That's fine if the real corner is out of shot.`);
  for (const c of CELLS) {
    const b = rects[c.key];
    if (b && b[2] - b[0] > width * 0.15) warnings.push(`${c.label} is very wide. It should hug just that one cell.`);
  }
  for (const s of SIDES) {
    const a = rects[`${s}.up`], b = rects[`${s}.down`];
    if (a && b && same(a, b)) warnings.push(`The two ${s} cells are the same box.`);
  }

  async function save() {
    const hive = (s: Alliance) => ({ crop: cropOf(rects, s, width, height)!, cells: [rects[`${s}.up`]!, rects[`${s}.down`]!] as [Box, Box] });
    const body: Omit<Calib, "camera" | "width" | "height"> = {
      corners: corners.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]),
      hives: { red: hive("red"), blue: hive("blue") },
    };
    setSaving(true);
    setStatus("Saving…");
    try {
      const res = await fetch(`/api/calib/${encodeURIComponent(id)}`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `error ${res.status}`);
      setStatus(onSaved ? "Saved." : `Saved. kscout process --camera ${id} will use it.`);
      onSaved?.();
    } catch (e) {
      setStatus(`Couldn't save: ${e instanceof Error ? e.message : "no connection"}. Your work is still here, so try again.`);
    } finally { setSaving(false); }
  }

  const hint = typeof sel === "number"
    ? corners[sel] ? `Drag the ${CORNER_NAMES[sel].toLowerCase()} to adjust it.` : `Click the ${CORNER_NAMES[sel].toLowerCase()} of the field (tile corner at the wall). If it's out of shot, click in the margin around the picture.`
    : sel?.endsWith(".crop") ? "Drag the box or its handles so it covers the whole hive, both cells. Usually the automatic box is right."
    : sel ? (rects[sel] ? "Drag the box to move it, or a handle to resize it." : `Drag a box around the ${CELLS.find((c) => c.key === sel)!.label.toLowerCase().replace(":", "'s")}.`)
    : "Check the grid lines sit on the tile seams, then confirm.";

  const stepButton = (k: Sel, label: string, ok: boolean, note?: string) => (
    <button onClick={() => setSel(k)} aria-current={sel === k ? "step" : undefined}
      className={`w-full text-left min-h-9 py-1.5 px-2 rounded flex items-start gap-2 leading-snug ${sel === k ? "bg-selected text-selected-text" : "text-text-body"}`}>
      <span className={`num w-5 text-[12px] ${ok ? "text-done-text" : "text-text-label"}`} aria-hidden>{ok ? "✓" : "○"}</span>
      <span>{label}{note && <span className="block text-[12px] text-text-label">{note}</span>}</span>
    </button>
  );

  // Everything drawn over the picture; the loupe draws the same thing zoomed in.
  const scene = (u: number) => (
    <>
      <image href={src} width={width} height={height} />
      <g pointerEvents="none">
        {grid.map(([a, b], i) => (
          <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#8E75FF" strokeOpacity={0.85} strokeWidth={1.2 * u} />
        ))}
        {SIDES.map((s) => {
          const crop = cropOf(rects, s, width, height), a = rects[`${s}.up`], b = rects[`${s}.down`];
          if (!crop || !a || !b) return null;
          const z = hiveZone(crop, a, b, width);
          return (
            <g key={s} fill="none" stroke={COLOR[s]}>
              <rect x={z[0]} y={z[1]} width={z[2] - z[0]} height={z[3] - z[1]} rx={8 * u} strokeOpacity={0.45} strokeWidth={u} strokeDasharray={`${2 * u} ${5 * u}`} />
              <rect x={crop[0]} y={crop[1]} width={crop[2] - crop[0]} height={crop[3] - crop[1]} strokeOpacity={sel === `${s}.crop` ? 1 : 0.5} strokeWidth={(sel === `${s}.crop` ? 2 : 1) * u} />
            </g>
          );
        })}
        {CELLS.map(({ key }) => {
          const b = rects[key], on = sel === key, color = COLOR[sideOf(key)];
          return b && (
            <rect key={key} x={b[0]} y={b[1]} width={b[2] - b[0]} height={b[3] - b[1]} fill={color} fillOpacity={on ? 0.2 : 0.08}
              stroke={color} strokeWidth={(on ? 2.5 : 1.5) * u} strokeDasharray={key.endsWith("down") ? `${6 * u} ${4 * u}` : undefined} />
          );
        })}
        {corners.map((c, i) => (
          <g key={i}>
            <circle cx={c[0]} cy={c[1]} r={9 * u} fill="none" stroke={sel === i ? "#F4F3F8" : "#6E50FF"} strokeWidth={2 * u} />
            <circle cx={c[0]} cy={c[1]} r={1.5 * u} fill="#F4F3F8" />
            <text x={c[0] + 13 * u} y={c[1] - 8 * u} fill="#F4F3F8" fontSize={14 * u} fontFamily="monospace">{i + 1}</text>
          </g>
        ))}
      </g>
    </>
  );

  const selBox = typeof sel === "string" ? boxOf(sel) : undefined;
  const aiming = cursor && (drag ? drag.mode !== "pick" && drag.mode !== "move" : missing !== null && sel === missing);
  const loupeLeft = cursor ? cursor[0] > (view[0] + view[2]) / 2 : false;
  const LOUPE = 140, zoom = 3; // css px, and how much bigger than the main picture

  return (
    <>
      <header className="mb-6">
        {!onSaved && <>
          <Link href="/calibrate" className="text-link text-[12px]">← Calibration</Link>
          <h1 className="num text-[28px] font-medium">{id}</h1>
        </>}
        <p className="text-text-secondary" aria-live="polite">{hint}</p>
      </header>
      <div className="flex flex-wrap gap-5">
        <div className="card overflow-hidden flex-[999_1_560px] min-w-0 h-fit relative">
          <svg ref={svg} viewBox={`${view[0]} ${view[1]} ${view[2] - view[0]} ${view[3] - view[1]}`} role="application" tabIndex={0}
            aria-label={`Still frame from camera ${id}. Arrow keys nudge the selected item.`}
            className={`w-full block select-none touch-none bg-inset ${sel === null ? "cursor-default" : "cursor-crosshair"}`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onKeyDown={nudge}
            onPointerLeave={() => { if (!drag) setCursor(null); }}>
            {scene(px)}
            {selBox && HANDLES.map((h) => {
              const [x, y] = handleAt(selBox, h);
              return <rect key={h} x={x - 5 * px} y={y - 5 * px} width={10 * px} height={10 * px} rx={2 * px} fill="#F4F3F8"
                stroke={COLOR[sideOf(sel as RectKey)]} strokeWidth={1.5 * px} pointerEvents="none" />;
            })}
          </svg>
          {aiming && (
            <svg aria-hidden width={LOUPE} height={LOUPE} className="absolute top-2 pointer-events-none rounded-full ring-2 ring-hairline bg-inset"
              style={loupeLeft ? { left: 8 } : { right: 8 }}
              viewBox={`${cursor[0] - (LOUPE * px) / zoom / 2} ${cursor[1] - (LOUPE * px) / zoom / 2} ${(LOUPE * px) / zoom} ${(LOUPE * px) / zoom}`}>
              {scene(px / zoom)}
              <path d={`M${cursor[0] - 8 * px} ${cursor[1]}h${16 * px}M${cursor[0]} ${cursor[1] - 8 * px}v${16 * px}`} stroke="#F4F3F8" strokeWidth={px / zoom} strokeOpacity={0.8} />
            </svg>
          )}
        </div>
        <div className="card p-5 flex-[1_1_300px] max-w-[360px] h-fit">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <h2 className="text-[14px] font-medium">Steps</h2>
            <button className="pressable btn btn-secondary h-8 px-3 text-[12px]" disabled={!history.length} onClick={undo}>Undo</button>
          </div>
          <ol className="space-y-0.5">
            {CORNER_NAMES.map((l, i) => <li key={l}>{stepButton(i, `${i + 1}. ${l}`, corners.length > i)}</li>)}
            {CELLS.map((c) => <li key={c.key}>{stepButton(c.key, c.label, Boolean(rects[c.key]))}</li>)}
          </ol>
          <h3 className="text-[12px] text-text-label mt-4 mb-1">Optional</h3>
          <ul className="space-y-0.5 mb-5">
            {SIDES.filter((s) => cropOf(rects, s, width, height)).map((s) => (
              <li key={s} className="flex items-center gap-1">
                {stepButton(`${s}.crop`, `Whole ${s} hive`, true, rects[`${s}.crop`] ? "Edited by hand" : "Automatic")}
                {rects[`${s}.crop`] && (
                  <button className="text-link text-[12px] px-2 min-h-9" onClick={() => {
                    const rest = { ...rects };
                    delete rest[`${s}.crop`];
                    commit({ ...doc, rects: rest });
                  }}>Reset</button>
                )}
              </li>
            ))}
            {(corners.length > 0 || Object.keys(rects).length > 0) && (
              <li><button className="text-link text-[13px] min-h-9 px-2" onClick={() => { commit({ corners: [], rects: {} }); setSel(0); }}>Start over</button></li>
            )}
          </ul>
          <p className="text-[12px] text-text-label mb-4">Click any step to change it. The dotted outline is where a ball counts as a shot at that hive.</p>
          {blocked && <p role="alert" className="text-[13px] text-bad mb-3">{blocked}</p>}
          {share !== null && !gridBad && (
            <p className="text-[12px] text-text-secondary mb-2">
              Camera sees {Math.round(share * 100)}% of the field.{share < 0.9 && " Robots out of shot are marked out of shot, not as tracking failures."}
            </p>
          )}
          {warnings.map((w) => <p key={w} className="text-[12px] text-text-secondary mb-2">{w}</p>)}
          <button className="btn btn-primary pressable w-full justify-center" disabled={missing !== null || !!blocked || saving || !!drag} onClick={save}>
            Confirm calibration
          </button>
          {onCancel && <button className="btn btn-secondary pressable w-full justify-center mt-2" onClick={onCancel}>Cancel</button>}
          {status && <p className="text-[13px] text-text-secondary mt-3" role="status">{status}</p>}
        </div>
      </div>
    </>
  );
}
