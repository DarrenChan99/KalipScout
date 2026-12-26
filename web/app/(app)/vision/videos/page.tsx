"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { MAX_UPLOAD_BYTES, WAITING } from "@/lib/jobs";
import { viewNote, youtubeId, type StreamResult, type VideoJob, type VisionResult } from "@/lib/vision";
import { Replay } from "@/components/vision/Replay";
import { StreamList } from "@/components/vision/StreamList";

type Detail = { data: VisionResult; video: string | null; job: VideoJob; jobs?: undefined } | { data: StreamResult; job: VideoJob; jobs: VideoJob[] };

async function request(url: string, init?: RequestInit) {
  const response = await fetch(url, init);
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw Error(body?.error ?? "Couldn’t open this video. Try again.");
  return body;
}

export default function Vision() {
  const id = useSearchParams().get("video");
  if (process.env.NODE_ENV !== "development")
    return <p className="card p-6 max-w-[980px] mx-auto">Vision only runs on the scouting computer for now. Open KalipScout there at localhost:3100.</p>;
  return id ? <Match key={id} id={id} /> : <Videos />;
}

function Match({ id }: { id: string }) {
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState("");
  useEffect(() => {
    request("/api/vision?id="+encodeURIComponent(id)).then(setDetail).catch(e => setError(e.message));
  }, [id]);
  const { stream, n } = detail?.job ?? {};
  return <>
    <Link href={"/vision/videos"+(stream ? `?video=${stream}&m=${n}` : "")} className="text-link font-semibold">{stream ? "← All matches of this stream" : "← All videos"}</Link>
    {error ? <p role="alert">{error}</p> : detail ? detail.jobs ? <StreamList {...detail}/> : <Replay {...detail}/> :
      <div className="mt-5 card p-6" aria-busy="true">Opening replay…</div>}
  </>;
}

const labels = { queued: "Waiting", uploading: "Working", fetching: "Working", processing: "Working",
  "needs-input": "Needs one fix", done: "Ready", failed: "Failed" };

function Videos() {
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [url,setUrl] = useState("");
  const [stream,setStream] = useState(false);
  const [busy,setBusy] = useState(false);
  const [loaded,setLoaded] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const pending = jobs.some(j => WAITING.includes(j.status) || j.status === "needs-input");
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const body = await request("/api/vision");
        if (active) { setJobs(body.jobs); setLoadError(""); setLoaded(true); }
      } catch (e) { if (active) setLoadError((e as Error).message); }
    }
    if (!busy) void refresh();
    const timer = pending && !busy ? setInterval(() => { if (!document.hidden) void refresh(); },3000) : undefined;
    return () => { active = false; clearInterval(timer); };
  }, [pending,busy]);

  async function add(video?: File) {
    setError("");
    if (!video && !youtubeId(url.trim())) return setError("Paste a YouTube video link, including https://.");
    if (video && video.size > MAX_UPLOAD_BYTES) return setError("Choose a video up to 900 MB.");
    setBusy(true);
    try {
      const job = await request("/api/vision"+(video ? "?name="+encodeURIComponent(video.name) : ""),
        { method:"POST", body: video ?? JSON.stringify({ url:url.trim(), ...(stream && { kind:"stream" }) }) });
      setJobs(list => [job,...list]);
      setUrl("");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="max-w-[980px] mx-auto">
    <header className="flex items-center justify-between mb-6">
      <h1 className="display text-[40px] md:text-[56px] font-extrabold leading-none">Vision</h1>
      <Link href="/record" className="text-link font-semibold flex items-center gap-2"><Icon k="video" size={17}/> Record</Link>
    </header>
    <form className="card p-5 md:p-6" onSubmit={e => { e.preventDefault(); void add(); }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{stream ? "Add an event livestream" : "Add a match"}</h2>
        <div className="seg">
          <button type="button" aria-pressed={!stream} onClick={() => setStream(false)}>One match</button>
          <button type="button" aria-pressed={stream} onClick={() => setStream(true)}>Livestream</button>
        </div>
      </div>
      <p className="mt-2 text-text-secondary">{stream ? "Vision lists every match in it. Then you choose which ones to analyze." : "Follow the ball count, then check the moments Vision flagged."}</p>
      <div className="flex flex-wrap items-center gap-3 mt-5">
        <input aria-label="YouTube link" type="url" value={url} onChange={e => setUrl(e.target.value)}
          className="bg-inset border-2 border-control-border rounded-control px-3 h-12 text-base w-full lg:flex-1 min-w-0"
          placeholder="Paste a YouTube link"/>
        <button disabled={busy} className="btn btn-primary justify-center grow lg:grow-0">{stream ? "Find matches" : "Analyze"}</button>
        {!stream && <><span className="text-text-secondary">or</span>
        <button type="button" disabled={busy} className="btn btn-secondary justify-center grow lg:grow-0" onClick={() => file.current?.click()}>Upload video</button></>}
        <input hidden type="file" accept="video/*" ref={file} onChange={e => {
          const f = e.target.files?.[0]; if (f) void add(f); e.target.value="";
        }}/>
      </div>
      {busy && <p role="status" className="mt-4">Adding video… Keep this tab open.</p>}
      {error && <p role="alert" className="mt-4 text-bad">{error}</p>}
    </form>
    <div className="flex items-center justify-between mt-9 mb-4">
      <h2 className="text-xl font-semibold">Videos</h2>
      <Link href="/vision" prefetch={false} className="text-link font-semibold">Match archive</Link>
    </div>
    {loadError && <p role="alert">{loadError}</p>}
    <div className="card overflow-hidden divide-y divide-hairline" aria-live="polite">
      {!jobs.length && !loadError && <p className="p-5 text-text-secondary">{loaded ? "Your first video will appear here." : "Loading videos…"}</p>}
      {jobs.filter(j => !jobs.some(s => s.id === j.stream)).map(j => {
        const own = jobs.filter(k => k.stream === j.id), left = own.filter(k => WAITING.includes(k.status)).length;
        const ready = j.status === "done", fix = j.status === "needs-input", failed = j.status === "failed";
        const working = labels[j.status] === "Working";
        const content = <>
          <span className="hidden sm:grid place-items-center w-12 h-12 rounded-panel bg-raised text-primary shrink-0"><Icon k="video" size={22}/></span>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-base truncate">{j.title}</div>
            <div className="text-text-secondary text-[13px] mt-1 break-words">{j.sample ? "Sample data · Counts are unreliable" :
              failed ? j.error || "Processing stopped unexpectedly." : working ? (j.stage || "Loading video")+" · "+Math.round((j.progress ?? 0)*100)+"%" :
              ready && j.kind === "stream" ? [`${j.found} matches found`,own.some(k => k.status === "done") && own.filter(k => k.status === "done").length+" analyzed",left > 0 && left+" waiting"].filter(Boolean).join(" · ") :
              ready ? j.doubt ?? viewNote(j) ?? "Open replay" : fix ? "Vision needs your help with one step" : "Waiting for the local analysis worker"}</div>
            {working && <progress aria-label="Analysis" className="w-full h-1.5 accent-primary" value={j.progress ?? 0} max="1"/>}
          </div>
          <span className={"pill "+(j.doubt ? "pill-review" : ready ? "pill-done" : fix || failed ? "pill-review" : working ? "bg-processing-bg text-processing-text" : "pill-queued")}>{j.doubt ? "Check field" : labels[j.status]}</span>
          {(ready || fix) && <span className="text-link text-xl">›</span>}
        </>;
        const row = "flex gap-3 items-center p-4 md:p-5";
        return ready || fix ? <Link key={j.id} className={row+" hover:bg-row-hover"} href={"/vision/videos?video="+j.id}>{content}</Link>
          : <div key={j.id} className={row}>{content}</div>;
      })}
    </div>
  </div>;
}

