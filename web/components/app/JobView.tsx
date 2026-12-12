"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Calibrator } from "@/components/Calibrator";
import { SLOTS, WAITING, canDeleteJob, type JobStatus, type Slot, type Tap, type WorkerState } from "@/lib/jobs";
import type { JobDetail, JobMatch } from "@/lib/db";
import { StatusPill } from "./Recorder";
import { PillOrb, WorkingPanel, ago } from "./Working";
import { DeleteButton } from "@/components/DeleteButton";

type View = Omit<JobDetail, "worker" | "ahead"> & { offline: boolean; worker: { state: WorkerState; seen_at: string | null; poll_s: number; ahead: number } };

/** The waiting screen for uploading / queued / fetching / processing: who has the job and what's happening. */
function Waiting({ job }: { job: View }) {
  const w = job.worker;
  if (job.status === "uploading")
    return <WorkingPanel orb="breathing" title="Waiting for your upload" detail="Keep the Record tab open until it finishes." />;
  if (w.state === "offline") {
    const seen = ago(w.seen_at);
    return <WorkingPanel orb="connecting" stopped title="The Mac worker isn't running"
      detail={<>{seen ? `Last seen ${seen}.` : "It hasn't run yet."} On the Mac run <code className="num">uv run kscout worker</code>. This job starts on its own.</>} />;
  }
  if (w.state === "busy")
    return <WorkingPanel orb="connecting" title="The Mac is finishing another job"
      detail={w.ahead ? `${w.ahead} more waiting before this one.` : "This one is next."} />;
  if (w.state === "idle" && w.poll_s > 60 && w.seen_at) {
    const by = new Date(Date.parse(w.seen_at) + w.poll_s * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return <WorkingPanel orb="breathing" title="Mac worker is idle"
      detail={`It checks for new jobs every ${Math.round(w.poll_s / 60)} min so the database can sleep. This one starts by ${by}.`} />;
  }
  if (w.state === "idle")
    return <WorkingPanel orb="connecting" title="Mac worker connected" detail="Picking this job up…" />;
  if (job.status === "processing")
    return <WorkingPanel orb={/video/.test(job.stage ?? "") ? "composing" : "working"} title="Analyzing" detail={job.stage ?? "Starting…"} progress={job.progress} />;
  return <WorkingPanel orb="searching" title="Getting the matches ready" detail={job.stage ?? "Starting…"} progress={job.progress} />;
}
const STEPS: { key: JobStatus[]; label: string }[] = [
  { key: ["uploading", "queued", "fetching"], label: "Download" },
  { key: ["needs-input"], label: "Calibrate + tap robots" },
  { key: ["processing"], label: "Analyze" },
  { key: ["done", "failed"], label: "Results" },
];

async function act(id: string, body: object) {
  const r = await fetch(`/api/jobs/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return r.ok ? null : ((await r.json().catch(() => ({}))).error ?? "Something went wrong");
}

export function JobView({ id }: { id: string }) {
  const [job, setJob] = useState<View | null | "missing">(null);
  const [recal, setRecal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => fetch(`/api/jobs/${id}`).then(async (r) => setJob(r.ok ? await r.json() : "missing")).catch(() => {}), [id]);
  // Poll only while the worker side has the job and the tab is visible: an open Results tab must not keep Neon awake.
  const waiting = job === null || (job !== "missing" && WAITING.includes(job.status));
  useEffect(() => {
    load();
    if (!waiting) return;
    const t = setInterval(() => { if (!document.hidden) load(); }, 3000);
    return () => clearInterval(t);
  }, [load, waiting]);

  if (job === null) return <div className="card h-[420px] animate-pulse" aria-busy="true" />;
  if (job === "missing") return <div className="card p-5 text-[14px]">This job doesn&apos;t exist or belongs to another team. <Link className="text-link" href="/record">Back to Record</Link></div>;

  const step = STEPS.findIndex((s) => s.key.includes(job.status));
  const pending = job.matches.filter((m) => m.status === "pending");
  const calibrate = job.status === "needs-input" && (!job.calibrated || recal) && job.width && job.height;
  const tapsDone = pending.every((m) => m.taps);

  return (
    <div className="space-y-5">
      <header>
        <Link href="/record" className="text-link text-[12px]">← Record</Link>
        <div className="flex items-center gap-3 flex-wrap mt-1">
          <h1 className="text-[30px] md:text-[40px] font-extrabold display leading-[1.05] tracking-[-0.03em]">{job.matches.map((m) => m.match).join(", ")}</h1>
          <StatusPill status={job.status} live={job.worker.state === "this"} />
        </div>
        <p className="label mt-1">{job.event} · {job.source === "youtube" ? <a className="text-link" href={job.url ?? "#"} target="_blank" rel="noreferrer">YouTube</a> : "Upload"}</p>
        {canDeleteJob(job.status, job.worker_at, job.status_at) && (
          <div className="mt-2 -ml-2">
            <DeleteButton api={`/api/jobs/${id}`} then="/record" label="Delete recording"
              confirm={job.status === "done" ? "Removes this recording. Match stats stay; delete those from Match Review." : "Removes this recording and its upload."} />
          </div>
        )}
      </header>

      <ol className="seg flex-wrap !inline-flex max-w-full" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s.label} className={`!h-9 !text-[13px] ${i < step ? "!text-text" : i > step ? "opacity-60" : ""}`} aria-current={i === step ? "page" : undefined}>
            <span className="num mr-1.5">{i < step ? "✓" : i + 1}</span>{s.label}
          </li>
        ))}
      </ol>

      {job.error && <p role="alert" className="card p-4 text-[14px] text-bad !shadow-[0_0_0_2px_var(--color-bad-muted)]">{job.error}</p>}
      {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}

      {["uploading", "queued", "fetching", "processing"].includes(job.status) && <Waiting job={job} />}

      {calibrate && (
        <section aria-label="Calibrate">
          <h2 className="text-[15px] font-semibold mb-1">1 · Calibrate this camera</h2>
          <p className="label mb-3">Once per video: every match in this job uses it.</p>
          <Calibrator id={job.camera} width={job.width!} height={job.height!} initial={job.calib}
            onSaved={() => { setRecal(false); load(); }} onCancel={job.calibrated ? () => setRecal(false) : undefined} />
        </section>
      )}

      {job.status === "needs-input" && !calibrate && (
        <section aria-label="Tap robots" className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-[15px] font-semibold">2 · Tap each robot</h2>
              <p className="label">On each match&apos;s start frame, tap the robots in the order shown. <button className="text-link" onClick={() => setRecal(true)}>Edit calibration</button></p>
            </div>
            <button className="pressable btn btn-primary h-11 px-5" disabled={!tapsDone}
              onClick={async () => { setError(await act(id, { action: "start" })); load(); }}>
              Start analysis
            </button>
          </div>
          {pending.map((m) => <TapRobots key={m.match} id={id} m={m} onSaved={load} />)}
        </section>
      )}

      {["processing", "done", "failed"].includes(job.status) && (
        <section className="card !rounded-3xl p-5" aria-label="Matches">
          <ul className="divide-y divide-hairline">
            {job.matches.map((m) => (
              <li key={m.match} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="num text-[14px]">{m.match}</div>
                  {m.error && <div className="label text-bad break-words">{m.error}</div>}
                </div>
                {m.status === "done" ? <Link className="pressable btn btn-secondary h-9 px-3" href={`/m/${encodeURIComponent(job.event)}/${encodeURIComponent(m.match)}`}>Match Review</Link>
                  : m.status === "failed" ? <span className="pill pill-review">Failed</span>
                  : job.status === "processing" && job.worker.state === "this" && job.stage?.startsWith(`${m.match}:`)
                    ? <span className="pill" style={{ background: "var(--color-processing-bg)", color: "var(--color-processing-text)" }}><PillOrb orb="working" />Working</span>
                    : <span className="pill pill-queued">Waiting</span>}
              </li>
            ))}
          </ul>
          {job.status === "failed" && (
            <button className="pressable btn btn-secondary h-10 px-4 mt-3" onClick={async () => { setError(await act(id, { action: "retry" })); load(); }}>
              Retry failed matches
            </button>
          )}
        </section>
      )}
    </div>
  );
}

/** Tap R1, R2, B1, B2 (skipping empty slots) on the t=0 frame. Coordinates go to the server in frame pixels. */
function TapRobots({ id, m, onSaved }: { id: string; m: JobMatch; onSaved: () => void }) {
  const img = useRef<HTMLImageElement>(null);
  const order = SLOTS.filter((_, i) => m.teams[i]);
  const [taps, setTaps] = useState<Tap[]>(m.taps ?? []);
  const [fewer, setFewer] = useState(false);
  const [msg, setMsg] = useState<string | null>(m.taps ? "Saved." : null);
  const next: Slot | undefined = order[taps.length];
  const team = (s: Slot) => { const n = m.teams[SLOTS.indexOf(s)]; return n > 0 ? n : "no #"; }; // -1 = robot, number not typed

  function tap(e: React.MouseEvent<HTMLImageElement>) {
    const el = img.current;
    if (!el || !next) return;
    const r = el.getBoundingClientRect();
    setTaps((t) => [...t, { slot: next, x: ((e.clientX - r.left) / r.width) * el.naturalWidth, y: ((e.clientY - r.top) / r.height) * el.naturalHeight }]);
    setMsg(null);
  }
  async function save() {
    const err = await act(id, { action: "taps", match: m.match, taps });
    setMsg(err ?? "Saved.");
    if (!err) onSaved();
  }
  const nat = img.current ? [img.current.naturalWidth, img.current.naturalHeight] : [1920, 1080];

  return (
    <div className="tile p-4 space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="num text-[15px] font-semibold">{m.match}</h3>
        <p className="text-[13px] text-text-secondary" aria-live="polite">
          {next ? <>Tap <b className="text-text">{next} · {team(next)}</b></> : "All robots tapped."}
        </p>
      </div>
      {m.has_frame ? (
        <div className="relative select-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={img} src={`/api/jobs/${id}/frame/${encodeURIComponent(m.match)}`} alt={`Start frame of ${m.match}`} onClick={tap}
            className={`w-full block rounded-[var(--radius-control)] ${next ? "cursor-crosshair" : ""}`} draggable={false} />
          <svg viewBox={`0 0 ${nat[0]} ${nat[1]}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden>
            {taps.map((t) => (
              <g key={t.slot} transform={`translate(${t.x},${t.y})`}>
                <circle r={nat[0] / 60} fill="rgba(8,7,13,.6)" stroke={`var(--color-${t.slot[0] === "R" ? "red" : "blue"})`} strokeWidth={nat[0] / 400} />
                <text textAnchor="middle" dy="0.35em" fill="#F4F3F8" fontSize={nat[0] / 80} fontFamily="monospace">{t.slot}</text>
              </g>
            ))}
          </svg>
        </div>
      ) : <p className="label">No start frame for this match.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {taps.map((t) => (
          <span key={t.slot} className="num h-8 px-2.5 rounded-full bg-inset ring-1 ring-hairline inline-flex items-center gap-1.5 text-[12px]">
            <span className="w-[3px] h-3.5 rounded-full" style={{ background: `var(--color-${t.slot[0] === "R" ? "red" : "blue"})` }} />{t.slot} {team(t.slot)}
          </span>
        ))}
        <button className="pressable btn btn-secondary h-8 px-3 text-[12px]" disabled={!taps.length} onClick={() => { setTaps((t) => t.slice(0, -1)); setMsg(null); }}>Undo</button>
        <label className="text-[13px] inline-flex items-center gap-1.5 ml-auto">
          <input type="checkbox" checked={fewer} onChange={(e) => setFewer(e.target.checked)} /> Fewer robots on the field
        </label>
        <button className="pressable btn btn-primary h-8 px-3 text-[12px]" disabled={!!next && !fewer} onClick={save}>Save taps</button>
      </div>
      {msg && <p className="label" role="status">{msg}</p>}
    </div>
  );
}
