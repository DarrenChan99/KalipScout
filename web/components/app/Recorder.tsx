"use client";
import { useState } from "react";

type Mode = "match" | "solo";
const UPLOADS = [
  { title: "Q10 · NorCal Berkeley QT", sub: "Match · 31131, 37338 vs 23292, 13356", state: "uploading" as const, p: 0.62 },
  { title: "Solo · intake tune #3", sub: "23346 · shop · 2:41", state: "processing" as const },
  { title: "Q9 · NorCal Berkeley QT", sub: "Match · 20163, 23543 vs 27497, 30594", state: "done" as const },
];

/** Low side-angle tripod view (Saturday setup): field reads as a trapezoid, near edge wide. */
function FramingGuide() {
  const c = [[58, 214], [582, 214], [478, 96], [162, 96]] as const;
  return (
    <svg viewBox="0 0 640 270" className="absolute inset-0 w-full h-full" aria-hidden>
      <polygon points={c.map((p) => p.join(",")).join(" ")} fill="rgb(255 255 255 / .03)" stroke="rgb(255 255 255 / .55)" strokeWidth={1.5} strokeDasharray="6 6" />
      {c.map(([x, y], i) => (
        <g key={i} transform={`translate(${x},${y})`}>
          <circle r={11} fill="none" stroke="#fff" strokeWidth={1.5} />
          <circle r={2.5} fill="#fff" />
        </g>
      ))}
    </svg>
  );
}

export function Recorder() {
  const [mode, setMode] = useState<Mode>("match");
  const [file, setFile] = useState<File | null>(null);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4 lg:gap-6 items-start">
      <div className="space-y-4">
        <div role="group" aria-label="Recording mode" className="seg">
          <button aria-pressed={mode === "match"} onClick={() => setMode("match")} className="pressable">Match</button>
          <button aria-pressed={mode === "solo"} onClick={() => setMode("solo")} className="pressable">Solo run</button>
        </div>

        <div className="relative rounded-[var(--radius-card)] overflow-hidden aspect-[4/3] sm:aspect-[64/27] bg-[radial-gradient(120%_90%_at_50%_100%,#24232E_0%,#0E0E13_70%)] ring-1 ring-hairline">
          <FramingGuide />
          <div className="absolute top-3 left-3 right-3 flex justify-between text-[12px]">
            <span className="glass rounded-full px-2.5 h-7 inline-flex items-center gap-1.5 text-text-body">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2v6M8 22l4-14 4 14M6 22h12" /></svg>
              Tripod · low side view
            </span>
            <span className="glass rounded-full px-2.5 h-7 inline-flex items-center num text-text-body">1080p · 30</span>
          </div>
        </div>
        <p className="-mt-1 text-[13px] text-text-secondary">
          Line up all four field corners with the circles, audience side nearest you. Hold landscape.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <label className="pressable btn btn-primary h-14 px-6 rounded-full text-[16px] cursor-pointer flex-1 sm:flex-none justify-center">
            <span className="w-4 h-4 rounded-full bg-white" />
            {mode === "match" ? "Record match" : "Record solo run"}
            <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={(ev) => setFile(ev.target.files?.[0] ?? null)} />
          </label>
          <label className="pressable btn btn-secondary h-14 px-5 rounded-full cursor-pointer">
            Choose video
            <input type="file" accept="video/*" className="sr-only" onChange={(ev) => setFile(ev.target.files?.[0] ?? null)} />
          </label>
        </div>
        {file && (
          <p className="text-[13px] text-text-secondary">
            Ready: <span className="text-text">{file.name}</span> · <span className="num">{(file.size / 1e6).toFixed(0)} MB</span>. Uploading works in the next build.
          </p>
        )}
      </div>

      <aside className="space-y-4">
        <section className="card p-5">
          <h2 className="text-[15px] font-semibold mb-3">{mode === "match" ? "Tag this match" : "Tag this run"}</h2>
          {mode === "match" ? (
            <dl className="space-y-3 text-[14px]">
              <Field label="Event" value="NorCal Berkeley QT" />
              <Field label="Match" value={<span className="num">Q11</span>} />
              <div>
                <dt className="label mb-1.5">Alliances (from schedule)</dt>
                <dd className="grid grid-cols-2 gap-2 num">
                  {[["red", 23279], ["blue", 28118], ["red", 6165], ["blue", 32130]].map(([a, n]) => (
                    <span key={n} className="h-9 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline inline-flex items-center gap-2 px-2.5">
                      <span className="w-[3px] h-4 rounded-full" style={{ background: `var(--color-${a})` }} />{n}
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
          ) : (
            <dl className="space-y-3 text-[14px]">
              <Field label="Robot" value={<><span className="num">23346</span> BIOBUZZ</>} />
              <Field label="Drill" value="Shooting from launch zone" />
              <Field label="Where" value="Shop field" />
            </dl>
          )}
          <p className="label mt-4">Videos stay private to your team album.</p>
        </section>

        <section className="card p-5">
          <h2 className="text-[15px] font-semibold mb-3">Recent uploads</h2>
          <ul className="space-y-3.5">
            {UPLOADS.map((u) => (
              <li key={u.title}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[14px] truncate">{u.title}</div>
                    <div className="label truncate">{u.sub}</div>
                  </div>
                  {u.state === "uploading" && <span className="num text-[12px] text-text-secondary pt-0.5">{Math.round(u.p! * 100)}%</span>}
                  {u.state === "processing" && <span className="pill" style={{ background: "var(--color-processing-bg)", color: "var(--color-processing-text)" }}>Processing</span>}
                  {u.state === "done" && <span className="pill pill-done">Done</span>}
                </div>
                {u.state === "uploading" && (
                  <div className="mt-2 h-1 rounded-full bg-inset overflow-hidden"><div className="h-full bg-action rounded-full" style={{ width: `${u.p! * 100}%` }} /></div>
                )}
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 h-10 px-3 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline">
      <dt className="label">{label}</dt>
      <dd className="truncate">{value}</dd>
    </div>
  );
}
