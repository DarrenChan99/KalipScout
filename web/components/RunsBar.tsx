"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { RunRow } from "@/lib/db";

export const runLabel = (r: Pick<RunRow, "name" | "created_at">) =>
  r.name ?? new Date(r.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const modelOf = (m: string | null) => m?.split("/").pop()?.replace(/\.pt$/, "") ?? "?";

/** Text that saves itself when you leave the field (PATCH `api` with { [field]: value }). */
function SaveField({ api, field, value, label, multiline, readOnly, className = "" }: {
  api: string; field: string; value: string | null; label: string; multiline?: boolean; readOnly?: boolean; className?: string;
}) {
  const [v, setV] = useState(value ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    if (v.trim() === (value ?? "")) return;
    const r = await fetch(api, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ [field]: v }) });
    setMsg(r.ok ? "Saved" : "Couldn't save");
    setTimeout(() => setMsg(null), 1500);
  }
  const cls = `w-full px-2.5 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline text-[13px] ${className}`;
  return (
    <label className="block min-w-0">
      <span className="label flex justify-between"><span>{label}</span><span aria-live="polite">{msg}</span></span>
      {multiline
        ? <textarea value={v} onChange={(e) => setV(e.target.value)} onBlur={save} readOnly={readOnly} rows={2} className={`${cls} py-2 resize-y`} />
        : <input value={v} onChange={(e) => setV(e.target.value)} onBlur={save} readOnly={readOnly} className={`${cls} h-9`} />}
    </label>
  );
}

/** Session (one video) and its runs: pick which run the page shows, name/comment it, make it current, re-process. */
export function RunsBar({ event, match, name, notes, runs, runId, currentRunId, canEdit }: {
  event: string; match: string; name: string | null; notes: string | null; runs: RunRow[]; runId: string | null;
  currentRunId: string | null; canEdit: boolean;
}) {
  const router = useRouter(), sp = useSearchParams();
  const [msg, setMsg] = useState<React.ReactNode>(null);
  const [busy, setBusy] = useState(false);
  const run = runs.find((r) => r.id === runId);
  const session = `/api/vision/match/${encodeURIComponent(event)}/${encodeURIComponent(match)}`;

  function pick(id: string) {
    const q = new URLSearchParams(sp);
    if (id === currentRunId) q.delete("run"); else q.set("run", id);
    router.push(`?${q}`, { scroll: false });
  }
  async function makeCurrent() {
    setBusy(true);
    const r = await fetch(`/api/runs/${runId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ current: true }) });
    setBusy(false);
    if (!r.ok) return setMsg("Couldn't switch runs.");
    setMsg(null);
    pick(runId!);
    router.refresh();
  }
  async function reprocess() {
    setBusy(true);
    const r = await fetch("/api/runs/rerun", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event, match }) });
    const d = await r.json().catch(() => ({}));
    setBusy(false);
    setMsg(r.ok ? <>Queued on the Mac. <Link className="text-link" href={`/record/${d.id}`}>Watch it</Link>; the new run shows here when it&apos;s done.</> : d.error ?? "Couldn't queue it.");
  }

  return (
    <section className="card p-4 space-y-3" aria-label="Session and runs">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
        <SaveField api={session} field="name" value={name} label="Session name" readOnly={!canEdit} />
        <SaveField api={session} field="notes" value={notes} label="Notes" multiline readOnly={!canEdit} />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="label">Run · {runs.length}</span>
          <select value={runId ?? ""} onChange={(e) => pick(e.target.value)} disabled={runs.length < 2}
            className="h-9 px-2 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline text-[13px] max-w-[320px]">
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {runLabel(r)} · {modelOf(r.model)} · {r.shots.length} shots{r.id === currentRunId ? " · current" : ""}
              </option>
            ))}
          </select>
        </label>
        {run && runId === currentRunId
          ? <span className="pill pill-done h-7">Current: used for team stats</span>
          : canEdit && run && <button className="pressable btn btn-secondary h-9 px-3 text-[13px]" disabled={busy} onClick={makeCurrent}>Make current</button>}
        {canEdit && <button className="pressable btn btn-secondary h-9 px-3 text-[13px]" disabled={busy} onClick={reprocess}>Re-process</button>}
      </div>
      {run && (
        <div key={run.id} className="grid gap-3 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
          <SaveField api={`/api/runs/${run.id}`} field="name" value={run.name} label="Run name" readOnly={!canEdit} />
          <SaveField api={`/api/runs/${run.id}`} field="comment" value={run.comment} label="Comment" readOnly={!canEdit} />
        </div>
      )}
      {msg && <p role="status" className="text-[13px] text-text-secondary">{msg}</p>}
    </section>
  );
}
