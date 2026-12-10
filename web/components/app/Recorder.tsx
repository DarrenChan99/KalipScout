"use client";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MAX_UPLOAD_BYTES, NO_NUMBER, WAITING, isYoutube, practiceSlug, type JobStatus } from "@/lib/jobs";
import { PillOrb } from "./Working";

export type ScheduleMatch = { n: number; red: number[]; blue: number[]; played: boolean };
export type MatchTag = { eventCode: string; eventName: string; match: number; schedule: ScheduleMatch[]; practice?: boolean };
type Source = { kind: "upload"; file: File; src: string } | { kind: "youtube"; url: string; videoId: string };
/** robots: practice only, how many slots (R1, R2, B1, B2 in order) hold a robot; their team numbers are optional. */
type Mark = { start_s: number; match: string; teams: string[]; robots: number };
type JobRow = { id: string; source: string; event: string; status: JobStatus; created_at: string; worker_at: string | null; matches: { match: string; status: string }[] };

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

const STATUS: Record<JobStatus, { label: string; cls: string; style?: React.CSSProperties }> = {
  uploading: { label: "Uploading", cls: "pill pill-queued" },
  queued: { label: "Queued", cls: "pill pill-queued" },
  fetching: { label: "Downloading", cls: "pill", style: { background: "var(--color-processing-bg)", color: "var(--color-processing-text)" } },
  "needs-input": { label: "Needs input", cls: "pill pill-review" },
  processing: { label: "Processing", cls: "pill", style: { background: "var(--color-processing-bg)", color: "var(--color-processing-text)" } },
  done: { label: "Done", cls: "pill pill-done" },
  failed: { label: "Failed", cls: "pill pill-review" },
};
/** `live`: the worker is beating for this job right now. Only then does the orb move, so a stuck job never looks busy. */
export function StatusPill({ status, live = false }: { status: JobStatus; live?: boolean }) {
  const s = STATUS[status];
  const busy = live && (status === "fetching" || status === "processing");
  return <span className={s.cls} style={s.style}>{busy && <PillOrb orb={status === "fetching" ? "searching" : "working"} />}{s.label}</span>;
}

const ytId = (u: string) => {
  try {
    const x = new URL(u);
    if (x.hostname === "youtu.be") return x.pathname.slice(1) || null;
    return x.searchParams.get("v") ?? x.pathname.match(/^\/(?:live|shorts|embed)\/([\w-]+)/)?.[1] ?? null;
  } catch { return null; }
};
const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const teamsOf = (m?: ScheduleMatch) => (m ? [m.red[0], m.red[1], m.blue[0], m.blue[1]].map((t) => String(t ?? "")) : ["", "", "", ""]);

type YTPlayer = { getCurrentTime(): number; destroy(): void };
declare global { interface Window { YT?: { Player: new (el: HTMLElement, o: object) => YTPlayer }; onYouTubeIframeAPIReady?: () => void } }
function loadYT(): Promise<NonNullable<Window["YT"]>> {
  return new Promise((ok) => {
    if (window.YT?.Player) return ok(window.YT);
    window.onYouTubeIframeAPIReady = () => ok(window.YT!);
    if (!document.querySelector("script[data-yt]")) {
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api"; s.dataset.yt = "1";
      document.head.appendChild(s);
    }
  });
}

/** The source's player plus a "what time is it" handle for marking. */
function Player({ source, timeRef }: { source: Source; timeRef: React.RefObject<() => number> }) {
  const video = useRef<HTMLVideoElement>(null);
  const yt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (source.kind === "upload") {
      timeRef.current = () => video.current?.currentTime ?? 0;
      return;
    }
    let p: YTPlayer | null = null, gone = false;
    loadYT().then((YT) => {
      if (gone || !yt.current) return;
      p = new YT.Player(yt.current, { videoId: source.videoId, playerVars: { playsinline: 1, rel: 0 } });
      timeRef.current = () => p?.getCurrentTime() ?? 0;
    });
    return () => { gone = true; p?.destroy(); };
  }, [source, timeRef]);
  return (
    <div className="relative rounded-[var(--radius-card)] overflow-hidden aspect-video bg-black ring-1 ring-hairline">
      {source.kind === "upload"
        ? <video ref={video} src={source.src} controls playsInline preload="metadata" className="absolute inset-0 w-full h-full" />
        : <div className="absolute inset-0 [&>iframe]:w-full [&>iframe]:h-full"><div ref={yt} /></div>}
    </div>
  );
}

export function Recorder({ tag }: { tag: MatchTag }) {
  const router = useRouter();
  const [source, setSource] = useState<Source | null>(null);
  const [url, setUrl] = useState("");
  const [marks, setMarks] = useState<Mark[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const timeRef = useRef<() => number>(() => 0);
  const byName = new Map(tag.schedule.map((m) => [`Q${m.n}`, m]));

  // Recent uploads refresh only while one of them is with the worker (and the tab is visible), so the page can sit open.
  const anyWaiting = !!jobs?.some((j) => WAITING.includes(j.status));
  useEffect(() => {
    let live = true;
    const load = () => fetch("/api/jobs").then((r) => (r.ok ? r.json() : { jobs: [] })).then((d) => live && setJobs(d.jobs)).catch(() => {});
    load();
    const t = anyWaiting ? setInterval(() => { if (!document.hidden) load(); }, 5000) : undefined;
    return () => { live = false; clearInterval(t); };
  }, [anyWaiting]);
  useEffect(() => () => { if (source?.kind === "upload") URL.revokeObjectURL(source.src); }, [source]);

  function pickFile(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!f.type.startsWith("video/")) return setError("That isn't a video file.");
    if (f.size > MAX_UPLOAD_BYTES) return setError(`That file is ${(f.size / 1e6).toFixed(0)} MB; the limit is 900 MB. Trim it to the matches you want.`);
    setMarks([]);
    setSource({ kind: "upload", file: f, src: URL.createObjectURL(f) });
  }
  function loadUrl() {
    setError(null);
    const id = isYoutube(url.trim()) ? ytId(url.trim()) : null;
    if (!id) return setError("Paste a YouTube link (youtube.com or youtu.be).");
    setMarks([]);
    setSource({ kind: "youtube", url: url.trim(), videoId: id });
  }
  function mark() {
    const start_s = Math.round(timeRef.current() * 10) / 10;
    if (tag.practice) {
      const base = practiceSlug();
      const name = marks.some((m) => m.match.startsWith(base)) ? `${base}-${marks.length + 1}` : base;
      return setMarks((ms) => [...ms, { start_s, match: name, teams: ["", "", "", ""], robots: 2 }].sort((a, b) => a.start_s - b.start_s));
    }
    const last = marks.at(-1)?.match;
    const lastN = last && /^Q\d+$/.test(last) ? Number(last.slice(1)) : tag.match - 1;
    const next = byName.get(`Q${lastN + 1}`);
    const name = next ? `Q${next.n}` : "";
    setMarks((ms) => [...ms, { start_s, match: name, teams: teamsOf(next), robots: 4 }].sort((a, b) => a.start_s - b.start_s));
  }
  const setMark = (i: number, m: Partial<Mark>) => setMarks((ms) => ms.map((x, j) => (j === i ? { ...x, ...m } : x)));

  async function submit() {
    if (!source) return;
    setError(null); setBusy("Creating job…");
    const res = await fetch("/api/jobs", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        source: source.kind, url: source.kind === "youtube" ? source.url : undefined, event: tag.eventCode,
        matches: marks.map((m) => ({
          match: m.match.trim(), start_s: m.start_s,
          teams: m.teams.map((t, k) => (tag.practice ? (k < m.robots ? Number(t) || NO_NUMBER : 0) : Number(t) || 0)),
        })),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setBusy(null); return setError(d.error ?? "Couldn't create the job."); }
    if (source.kind === "upload") {
      try {
        setBusy("Uploading…"); setProgress({ loaded: 0, total: source.file.size });
        const { upload } = await import("@vercel/blob/client");
        const b = await upload(`uploads/${d.id}/${source.file.name.replace(/[^\w.-]/g, "_")}`, source.file, {
          access: "public", handleUploadUrl: "/api/upload", clientPayload: d.id, multipart: true,
          onUploadProgress: (e) => setProgress({ loaded: e.loaded, total: e.total || source.file.size }),
        });
        const ok = await fetch(`/api/jobs/${d.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "uploaded", url: b.url }) });
        if (!ok.ok) throw new Error((await ok.json()).error);
      } catch (e) {
        setBusy(null); setProgress(null);
        const msg = (e as Error).message;
        return setError(/storage|quota|limit/i.test(msg) ? "Cloud storage is full. Unpin some match videos, then try again." : `Upload failed: ${msg}`);
      }
    }
    router.push(`/record/${d.id}`);
  }

  const ready = source && marks.length > 0 && marks.every((m) => m.match.trim()) && !busy;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-4 lg:gap-6 items-start">
      <div className="space-y-4">
        {source ? <Player source={source} timeRef={timeRef} /> : (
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
        )}
        {!source && <p className="-mt-1 text-[13px] text-text-secondary">Line up all four field corners with the circles, audience side nearest you. Hold landscape.</p>}

        <div className="flex flex-wrap items-center gap-3">
          <label className="pressable btn btn-primary h-14 px-6 rounded-full text-[16px] cursor-pointer flex-1 sm:flex-none justify-center">
            <span className="w-4 h-4 rounded-full bg-white" />
            Record match
            <input type="file" accept="video/*" capture="environment" className="sr-only" onChange={(ev) => pickFile(ev.target.files?.[0])} />
          </label>
          <label className="pressable btn btn-secondary h-14 px-5 rounded-full cursor-pointer">
            <Icon k="up" size={18} />Choose video
            <input type="file" accept="video/*" className="sr-only" onChange={(ev) => pickFile(ev.target.files?.[0])} />
          </label>
        </div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); loadUrl(); }}>
          <label className="sr-only" htmlFor="yt">YouTube link</label>
          <input id="yt" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="…or paste a YouTube link"
            className="flex-1 min-w-0 h-11 px-3 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline text-[14px]" inputMode="url" />
          <button className="pressable btn btn-secondary h-11 px-4" type="submit">Load</button>
        </form>
        {error && <p role="alert" className="text-[13px] text-bad">{error}</p>}

        {source && (
          <section className="card p-5 space-y-3" aria-label="Mark matches">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold">Mark matches</h2>
                <p className="label">Pause on the moment AUTO starts, then mark it. One video can hold several matches.</p>
              </div>
              <button className="pressable btn btn-primary h-10 px-4 shrink-0" onClick={mark}>Mark AUTO start</button>
            </div>
            {marks.length > 0 && (
              <ul className="space-y-2">
                {marks.map((m, i) => (
                  <li key={i} className="grid grid-cols-[64px_88px_minmax(0,1fr)_32px] gap-2 items-center">
                    <span className="num text-[13px]">{clock(m.start_s)}</span>
                    <input aria-label={tag.practice ? "Session name" : "Match"} list="sched" value={m.match} placeholder={tag.practice ? "name" : "Q12"} maxLength={16}
                      onChange={(e) => { const s = byName.get(e.target.value.trim().toUpperCase()); setMark(i, { match: e.target.value, ...(s ? { teams: teamsOf(s) } : {}) }); }}
                      className="num h-9 px-2 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline text-[13px]" />
                    <div className={`grid gap-1 ${tag.practice ? "grid-cols-[44px_repeat(4,minmax(0,1fr))]" : "grid-cols-4"}`}>
                      {tag.practice && (
                        <select aria-label="Robots in this video" value={m.robots} onChange={(e) => setMark(i, { robots: Number(e.target.value) })}
                          className="num h-9 px-1 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline text-[12px]">
                          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      )}
                      {m.teams.map((t, k) => (
                        <input key={k} aria-label={["R1", "R2", "B1", "B2"][k]} value={t} inputMode="numeric"
                          placeholder={tag.practice ? (k < m.robots ? "#?" : "") : "—"} disabled={tag.practice && k >= m.robots}
                          onChange={(e) => setMark(i, { teams: m.teams.map((x, j) => (j === k ? e.target.value.replace(/\D/g, "") : x)) })}
                          className="num h-9 min-w-0 px-1.5 rounded-[var(--radius-control)] bg-inset ring-1 ring-hairline text-[12px] disabled:opacity-30"
                          style={{ boxShadow: `inset 3px 0 0 var(--color-${k < 2 ? "red" : "blue"})` }} />
                      ))}
                    </div>
                    <button aria-label={`Remove mark at ${clock(m.start_s)}`} className="pressable h-8 w-8 rounded-full text-text-secondary hover:text-text"
                      onClick={() => setMarks((ms) => ms.filter((_, j) => j !== i))}>×</button>
                  </li>
                ))}
              </ul>
            )}
            <datalist id="sched">{tag.schedule.map((s) => <option key={s.n} value={`Q${s.n}`} />)}</datalist>
            <button className="pressable btn btn-primary w-full justify-center h-11" disabled={!ready} onClick={submit}>
              {busy ?? `Analyze ${marks.length || ""} match${marks.length === 1 ? "" : "es"}`}
            </button>
            {progress !== null && (() => {
              const pct = Math.round((progress.loaded / Math.max(progress.total, 1)) * 100), mb = (b: number) => Math.round(b / 1e6);
              return (
                <div className="space-y-1.5">
                  <p className="flex justify-between text-[12px] text-text-secondary" aria-live="polite">
                    <span>{pct >= 100 ? "Upload finished, handing it to the Mac…" : "Uploading video · keep this tab open"}</span>
                    <span className="num">{pct}% · {mb(progress.loaded)} / {mb(progress.total)} MB</span>
                  </p>
                  <div className="h-1 rounded-full bg-inset overflow-hidden" role="progressbar" aria-label="Upload" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full bg-action rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })()}
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <section className="card p-5">
          <h2 className="text-[15px] font-semibold mb-3">{tag.practice ? "Practice" : "Event"}</h2>
          {tag.practice ? (
            <p className="text-[14px] text-text-secondary">
              No event or schedule. Pick how many robots are in each video (1-4); team numbers are optional.
              Practice never changes team stats. <Link className="text-link" href="/record">Back to event matches</Link>
            </p>
          ) : (
            <dl className="space-y-3 text-[14px]">
              <Field label="Event" value={tag.eventName} />
              <Field label="Schedule" value={<span className="num">{tag.schedule.length} quals</span>} />
            </dl>
          )}
          {!tag.practice && <Link className="text-link text-[13px] mt-3 inline-block" href="/record?practice=1">Practice video (no event) →</Link>}
          <p className="label mt-4">The Mac worker downloads, analyzes and posts stats. Videos are unlisted links, kept for the newest 25 matches plus pinned ones.</p>
        </section>

        <section className="card p-5">
          <h2 className="text-[15px] font-semibold mb-3">Recent uploads</h2>
          {jobs === null ? <p className="label">Loading…</p> : jobs.length === 0 ? <p className="label">Nothing yet.</p> : (
            <ul className="space-y-3.5">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/record/${j.id}`} className="flex items-start justify-between gap-3 group">
                    <div className="min-w-0">
                      <div className="text-[14px] truncate group-hover:underline">{j.matches.map((m) => m.match).join(", ")} · {j.event}</div>
                      <div className="label truncate">{j.source === "youtube" ? "YouTube" : "Upload"} · {new Date(j.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
                    </div>
                    <StatusPill status={j.status} live={!!j.worker_at && Date.now() - Date.parse(j.worker_at) < 45_000} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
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
