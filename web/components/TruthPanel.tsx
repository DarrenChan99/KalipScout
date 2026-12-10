"use client";
import { useEffect, useRef, useState } from "react";
import type { RunRow, TruthTap } from "@/lib/db";
import { score, tappedSpan } from "@/lib/truth";
import { fmtT } from "@/lib/game";
import { runLabel } from "./RunsBar";
import { Card } from "./ui";

const SLOTS = ["R1", "R2", "B1", "B2"];
const pc = (x: number | null) => (x === null ? "—" : `${Math.round(x * 100)}%`);
/** Keys typed into a text field aren't taps. The timeline slider is an <input type="range">: focus left there must not
 *  swallow S/M/Z, so only text-like inputs count. */
const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && ["text", "search", "number", "email", "url", "tel", ""].includes((el as HTMLInputElement).type);
};

/** Ground truth: tap S / M the moment a ball leaves the robot, 1-4 picks the robot, Z undoes. Scores every run. */
export function TruthPanel({ api, t, seek, runs, runId, taps, setTaps, setRate }: {
  api: string; t: number; seek: (t: number) => void; runs: RunRow[]; runId: string | null;
  taps: TruthTap[]; setTaps: (f: (x: TruthTap[]) => TruthTap[]) => void; setRate: (r: number) => void;
}) {
  const [on, setOn] = useState(false);
  const [slot, setSlot] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef({ t, slot, taps });
  live.current = { t, slot, taps };
  const mine = useRef<number[]>([]); // ids tapped this visit, newest last: what Z undoes

  async function add(kind: "scored" | "missed") {
    const tap = { t: Math.round(live.current.t * 100) / 100, kind, slot: live.current.slot };
    const r = await fetch(api, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(tap) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setErr(d.error ?? "Couldn't save the tap.");
    setErr(null);
    mine.current.push(d.id);
    setTaps((x) => [...x, { id: d.id, ...tap }].sort((a, b) => a.t - b.t));
  }
  async function remove(id: number) {
    const r = await fetch(`${api}?id=${id}`, { method: "DELETE" });
    if (!r.ok) return setErr("Couldn't delete the tap.");
    mine.current = mine.current.filter((x) => x !== id);
    setTaps((x) => x.filter((p) => p.id !== id));
  }

  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === "s" || k === "m") add(k === "s" ? "scored" : "missed");
      else if (k === "z") { const id = mine.current.at(-1); if (id !== undefined) remove(id); }
      else if ("1234".includes(k) && k.length === 1) setSlot((s) => (s === SLOTS[+k - 1] ? null : SLOTS[+k - 1]));
      else if (k === "0") setSlot(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);

  const scores = runs.map((r) => ({ r, s: score(r.shots, taps) }));
  const sel = scores.find((x) => x.r.id === runId)?.s;
  const span = tappedSpan(taps);

  return (
    <Card title={`Ground truth · ${taps.length} taps${span ? ` · scored over ${fmtT(Math.max(0, span[0]))}–${fmtT(span[1])}` : ""}`}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button className={`pressable btn h-9 px-3 text-[13px] ${on ? "btn-primary" : "btn-secondary"}`} aria-pressed={on}
          onClick={() => { setOn(!on); if (!on) setRate(0.25); }}>
          {on ? "Tapping: on" : "Start tapping"}
        </button>
        {on && SLOTS.map((s, i) => (
          <button key={s} aria-pressed={slot === s} onClick={() => setSlot(slot === s ? null : s)}
            className={`num text-[12px] px-2 h-7 rounded ${slot === s ? "bg-[#262335] text-text" : "text-text-secondary"}`}>{i + 1} {s}</button>
        ))}
      </div>
      {on && (
        <p className="text-[12px] text-text-secondary mb-3">
          Play at 0.25× and press <kbd>S</kbd> (went in) or <kbd>M</kbd> (missed) the moment each ball leaves the robot.
          <kbd> 1</kbd>-<kbd>4</kbd> picks the robot for the next taps (optional), <kbd>Z</kbd> undoes. Saved as you go.
        </p>
      )}
      {err && <p role="alert" className="text-[12px] text-bad mb-2">{err}</p>}

      {taps.length > 0 && (
        <div className="overflow-x-auto -mx-1">
          <table className="data text-[12px]">
            <thead><tr><th>Run</th><th title="shots found / taps">Found</th><th title="detected, no tap">False</th><th title="tapped, not detected">Missed</th>
              <th>Recall</th><th>Precision</th><th title="detected scored − tapped scored">Scored ±</th><th title="scored/missed agrees with the tap">In/out</th>
              <th title="median detected − tapped time">Offset</th><th title="over taps that named a robot">Robot</th></tr></thead>
            <tbody>
              {scores.map(({ r, s }) => (
                <tr key={r.id} className={r.id === runId ? "bg-selected" : ""}>
                  <td className="whitespace-nowrap">{runLabel(r)}</td>
                  <td className="num">{s.found}/{s.taps}</td><td className="num">{s.falseShots.length}</td><td className="num">{s.missedTaps.length}</td>
                  <td className="num">{pc(s.recall)}</td><td className="num">{pc(s.precision)}</td>
                  <td className="num">{s.scoredError > 0 ? "+" : ""}{s.scoredError}</td><td className="num">{pc(s.outcomeRight)}</td>
                  <td className="num">{s.offset === null ? "—" : `${s.offset > 0 ? "+" : ""}${s.offset.toFixed(2)}s`}</td><td className="num">{pc(s.robotRight)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sel && (sel.falseShots.length > 0 || sel.missedTaps.length > 0) && (
        <div className="grid grid-cols-2 gap-3 mt-3 text-[12px]">
          <Mistakes title="False shots" items={sel.falseShots.map((x) => ({ key: `s${x.id}`, t: x.t, text: `${x.slot ?? "—"} ${x.scored ? "in" : "miss"}` }))} seek={seek} />
          <Mistakes title="Missed" items={sel.missedTaps.map((x) => ({ key: `t${x.id}`, t: x.t, text: `${x.slot ?? ""} ${x.kind === "scored" ? "in" : "miss"}` }))} seek={seek} />
        </div>
      )}

      {taps.length > 0 && (
        <details className="mt-3 text-[12px]">
          <summary className="cursor-pointer text-text-secondary">All taps</summary>
          <ul className="max-h-[200px] overflow-y-auto mt-1">
            {taps.map((p) => (
              <li key={p.id} className="flex items-center gap-2 h-7">
                <button className="flex-1 text-left hover:text-text" onClick={() => seek(p.t - 0.5)}>
                  <span className="num text-text-label mr-2">{fmtT(p.t)}</span>{p.kind === "scored" ? "in" : "miss"} {p.slot ?? ""}
                </button>
                <button aria-label={`Delete tap at ${fmtT(p.t)}`} className="text-text-secondary hover:text-text px-1" onClick={() => remove(p.id)}>×</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}

function Mistakes({ title, items, seek }: { title: string; items: { key: string; t: number; text: string }[]; seek: (t: number) => void }) {
  return (
    <div>
      <div className="label mb-1">{title} · {items.length}</div>
      <ul className="max-h-[160px] overflow-y-auto">
        {items.map((x) => (
          <li key={x.key}><button className="text-left hover:text-text h-6" onClick={() => seek(x.t - 0.5)}>
            <span className="num text-text-label mr-2">{fmtT(x.t)}</span>{x.text}</button></li>
        ))}
      </ul>
    </div>
  );
}
