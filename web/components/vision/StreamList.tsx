import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { WAITING } from "@/lib/jobs";
import { covers, isPractice, isRestart, longClock, marks, matchName, newest, viewNote, type StreamMatch, type StreamResult, type VideoJob } from "@/lib/vision";
import { YouTube, type PlayerRef } from "./Player";

const LEAD = 3; // seconds shown before a match starts
const input = "bg-inset border-2 border-control-border rounded-control px-3 text-base min-w-0";
const post = async (url: string, body: unknown) => {
  const r = await fetch(url,{ method:"POST", body:JSON.stringify(body) });
  const got = await r.json().catch(() => null);
  if (!r.ok) throw Error(got?.error ?? "That didn’t work. Try again.");
  return got;
};

export function StreamList({ data, job, jobs: first }: { data: StreamResult; job: VideoJob; jobs: VideoJob[] }) {
  const { matches } = data;
  return <>
    <header className="mt-3 mb-5">
      <h1 className="display font-bold text-2xl md:text-3xl">{data.event?.name ?? data.title ?? job.title}</h1>
      {!data.fix && <p className="mt-1 text-text-secondary">
        {covers(data)}{data.duration_s && ` · ${longClock(data.duration_s)} long`}</p>}
    </header>
    {data.fix ? <WhichEvent id={job.id} message={data.fix.message}/> : matches.length ? <Matches {...{ data,job,first }}/> :
      <p className="card p-5">No matches were found in this stream.</p>}
  </>;
}

function WhichEvent({ id, message }: { id: string; message: string }) {
  const router = useRouter();
  const [code,setCode] = useState("");
  const [error,setError] = useState("");
  async function answer(event: string | null) {
    try { await post("/api/vision?fix="+id,{ kind:"event", event }); router.push("/vision/videos"); }
    catch (e) { setError((e as Error).message); }
  }
  return <form className="card p-5 max-w-[620px]" onSubmit={e => { e.preventDefault(); void answer(code.trim()); }}>
    <h2 className="text-lg font-semibold">Which event is this?</h2>
    <p className="mt-1 text-text-secondary">{message} The code gives every match its name and teams.</p>
    <div className="flex flex-wrap gap-3 mt-4">
      <input className={input+" h-12 flex-1 basis-48 uppercase placeholder:normal-case"} aria-label="Event code" placeholder="Event code, like USUTSAQ" maxLength={16}
        autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={e => setCode(e.target.value)}/>
      <button className="btn btn-primary h-12" disabled={!code.trim()}>Find matches</button>
    </div>
    <button type="button" className="mt-3 min-h-10 text-link font-semibold" onClick={() => answer(null)}>It has no code. List the matches without names</button>
    {error && <p role="alert" className="mt-2 text-bad">{error}</p>}
  </form>;
}

function Matches({ data, job, first }: { data: StreamResult; job: VideoJob; first: VideoJob[] }) {
  const { matches } = data;
  const wanted = Number(useSearchParams().get("m") ?? -1);
  const start = matches[wanted] ? wanted : Math.max(0,matches.findIndex(m => !isRestart(m) && !isPractice(m)));
  const from = Math.max(0,matches[start].start-LEAD);
  const controls: PlayerRef = useRef(null);
  const list = useRef<HTMLDivElement>(null);
  const [time,setTime] = useState(Math.floor(from));
  const [jobs,setJobs] = useState(first);
  const [picked,setPicked] = useState<Set<number>>(new Set());
  const [team,setTeam] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");

  const latest = newest(jobs);
  const free = (n: number) => (latest.get(n)?.status ?? "failed") === "failed";
  const shown = matches.map((_,n) => n).filter(n => !isRestart(matches[n])).filter(n => !team || matches[n].teams?.some(t => String(t).startsWith(team)));
  const open = shown.filter(n => free(n) && !isPractice(matches[n])), chosen = [...picked].filter(free);
  const on = matches.findLastIndex(m => m.start-LEAD-1 <= time); // the match at this moment of the stream
  const pending = jobs.some(j => WAITING.includes(j.status));

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => {
      if (!document.hidden) fetch("/api/vision?id="+job.id).then(r => r.ok ? r.json() : null).then(d => { if (d) setJobs(d.jobs); }).catch(() => {});
    },3000);
    return () => clearInterval(timer);
  },[pending,job.id]);
  useEffect(() => { // back from a result: to the match it belongs to
    if (start === wanted) list.current?.querySelector(`[data-n="${start}"]`)?.scrollIntoView({ block:"center" });
  },[start,wanted]);

  function show(n: number) {
    const t = Math.max(0,matches[n].start-LEAD);
    setTime(Math.floor(t));
    controls.current?.seek(t);
  }
  async function analyze(which: number[]) {
    setBusy(true); setError("");
    try {
      const got = await post("/api/vision?stream="+job.id,which);
      setJobs(old => [...old,...got.jobs]);
      setPicked(new Set());
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  function pick(n: number) {
    const next = new Set(picked);
    if (!next.delete(n)) next.add(n);
    setPicked(next);
  }
  function arrows(e: React.KeyboardEvent) {
    const rows = [...list.current!.querySelectorAll<HTMLElement>("[data-n]")];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown:at+1, ArrowUp:at-1, Home:0, End:rows.length-1 }[e.key];
    if (at < 0 || to === undefined || !rows[to]) return;
    e.preventDefault();
    rows[to].focus();
  }
  function status(n: number) {
    const j = latest.get(n), name = matchName(matches[n],n);
    if (!j || j.status === "failed") return <button disabled={busy} onClick={() => analyze([n])} title={j?.error} aria-label={(j ? "Try again: " : "Analyze ")+name}
      className={"h-11 pl-1 sm:px-2 font-semibold hover:underline "+(j ? "text-review-text" : "text-link")}>{j ? "Try again" : "Analyze"}</button>;
    const link = "/vision/videos?video="+j.id;
    if (j.status === "done") return <Link href={link} aria-label={"Open the result of "+name} className="flex flex-col items-end justify-center h-11 text-xs text-text-secondary">
      <span className={"pill "+(j.doubt ? "pill-review" : "pill-done")}>{j.doubt ? "Check field ›" : "Ready ›"}</span>{!!j.differ && <span className="mt-0.5">{j.differ} differ</span>}</Link>;
    if (j.status === "needs-input") return <Link href={link} className="pill pill-review">Needs one fix ›</Link>;
    return j.status === "queued" ? <span className="pill pill-queued">Waiting</span> :
      <span className="pill bg-processing-bg text-processing-text" title={j.stage}>Working {Math.round((j.progress ?? 0)*100)}%</span>;
  }
  const group = (n: number) => isPractice(matches[n]) ? "Before the event" : /^[MF]/.test(matches[n].match ?? "") ? "Playoffs" : data.official ? "Qualifiers" : "Matches";
  const now = matches[on];
  const row = now && isRestart(now) ? matches.findIndex(m => m.id === now.id && !m.extra) : on; // a stopped start belongs to its full run
  return <div className="grid min-[1120px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-5 items-start">
    <div className="contents min-[1120px]:block min-[1120px]:sticky min-[1120px]:top-5 space-y-4">
      <div className="max-[1119px]:sticky top-0 z-20 -mx-4 px-4 py-2 md:mx-0 md:px-0 min-[1120px]:py-0 bg-ink min-[1120px]:bg-transparent">
        <YouTube id={data.youtube_id} from={from} play controls={controls} onTime={t => setTime(Math.floor(t))}/>
      </div>
      <Strip {...{ data,latest,time,on }} onPick={show}/>
      {now && <Now m={now} n={on}>{row !== on ? null : latest.has(on) ? status(on) :
        <button className="btn btn-primary" disabled={busy} onClick={() => analyze([on])}>Analyze {matchName(now,on)}</button>}</Now>}
    </div>
    <div className="min-w-0">
      <section className="card" aria-label="Matches">
        <div className="flex items-center gap-3 pl-2 pr-4 py-3 border-b-2 border-raised">
          <label className="flex items-center h-11 px-2 gap-3 font-semibold cursor-pointer">
            <input type="checkbox" className="accent-primary scheme-dark size-[18px]" disabled={!open.length} checked={open.length > 0 && open.every(n => picked.has(n))}
              onChange={e => setPicked(new Set(e.target.checked ? [...chosen,...open] : chosen.filter(n => !open.includes(n))))}/>
            Select all {open.length}
          </label>
          <input className={input+" h-11 ml-auto w-[128px] sm:w-44"} aria-label="Show only one team" placeholder="Team" inputMode="numeric" maxLength={6}
            value={team} onChange={e => setTeam(e.target.value.replace(/\D/g,""))}/>
        </div>
        <div ref={list} onKeyDown={arrows}>
          {shown.map((n,i) => {
            const m = matches[n], name = matchName(m,n), teams = (a: number) => m.teams?.slice(a,a+2).map(t => t || "?") ?? [];
            const head = !i || group(n) !== group(shown[i-1]) ? group(n) : null;
            const stops = m.extra ? [] : matches.map((_,k) => k).filter(k => isRestart(matches[k]) && matches[k].id === m.id);
            const done = latest.get(n)?.status === "done" ? latest.get(n) : undefined, views = done && viewNote(done);
            return <div key={n}>
              {head && <h2 className="lbl px-4 pt-4 pb-2">{head}</h2>}
              <div className={"flex items-center pl-2 pr-3 border-t border-divider "+(n === row ? "bg-selected" : "hover:bg-row-hover")}>
                <label className="grid place-items-center w-9 h-14 shrink-0 cursor-pointer">
                  {free(n) && <input type="checkbox" className="accent-primary scheme-dark size-[18px]" aria-label={"Select "+name} checked={picked.has(n)} onChange={() => pick(n)}/>}
                </label>
                <button data-n={n} aria-current={n === row || undefined} onClick={() => show(n)} title={marks(m).map(x => x.long).join(" ") || undefined}
                  className="flex-1 min-w-0 min-h-14 py-2 px-1 grid items-center text-left gap-x-2 sm:gap-x-3 grid-cols-[44px_84px_84px_1fr] sm:grid-cols-[52px_62px_98px_98px_1fr] rounded-control outline-offset-[-2px] outline-action focus-visible:outline-2">
                  <span className="num font-semibold text-base row-span-2 sm:row-span-1">{name.replace(/ \(\d+\)$/,"")}</span>
                  <span className="num text-[13px] text-text-secondary">{longClock(m.start)}</span>
                  {([["Red","text-red",0],["Blue","text-blue",2]] as const).map(([side,ink,a]) =>
                    <span key={side} className={"num text-[13px] sm:text-sm whitespace-nowrap row-start-2 sm:row-start-auto "+ink+(a ? " col-start-3" : " col-start-2")+" sm:col-start-auto"}>
                      {m.teams && <span className="sr-only">{side} </span>}{teams(a).join(" ")}</span>)}
                  <span className="text-xs text-review-text col-start-3 col-span-2 row-start-1 sm:col-start-auto sm:col-span-1 sm:row-start-auto">{marks(m).map(x => x.short).join(", ")}</span>
                </button>
                <div className="shrink-0 min-w-[52px] sm:min-w-[76px] flex justify-end">{status(n)}</div>
              </div>
              {done?.doubt && <p className="pl-12 pr-3 pb-2 text-xs text-review-text">{done.doubt}</p>}
              {views && <p className="pl-12 pr-3 pb-2 text-xs text-text-secondary">{views}</p>}
              {stops.length > 0 && <p className="pl-12 pr-3 pb-1 text-xs text-text-secondary">Stopped and started again:{stops.map(k =>
                <button key={k} className={"num h-8 px-2 hover:text-text "+(k === on ? "text-link font-semibold" : "")} aria-label={`Stopped start of ${name} at ${longClock(matches[k].start)}`}
                  onClick={() => show(k)}>{longClock(matches[k].start)}</button>)}</p>}
            </div>;
          })}
          {!shown.length && <p className="p-5 text-text-secondary">No match with team {team} in this stream.</p>}
        </div>
      </section>
      <div className="sticky z-30 bottom-[92px] md:bottom-4 mt-4" role="status">
        {error && <p className="tile p-3 mb-3 text-bad">{error}</p>}
        {chosen.length > 0 && <div className="tile flex items-center gap-3 p-3 pl-4">
          <p className="flex-1 min-w-0 leading-tight"><b className="font-semibold">{chosen.length} {chosen.length === 1 ? "match" : "matches"} selected</b>
            {chosen.length > 1 && <span className="block text-[13px] text-text-secondary">They run one after another.</span>}</p>
          <button className="h-10 px-2 text-link font-semibold" onClick={() => setPicked(new Set())}>Clear</button>
          <button className="btn btn-primary" disabled={busy} onClick={() => analyze(chosen)}>Analyze {chosen.length}</button>
        </div>}
      </div>
    </div>
  </div>;
}

/** The match at this moment, with its marks spelled out. */
function Now({ m, n, children }: { m: StreamMatch; n: number; children: React.ReactNode }) {
  const notes = marks(m);
  return <section className={"card p-4 "+(notes.length ? "" : "max-[1119px]:hidden")} aria-label="Match on screen">
    <div className="flex items-center gap-3">
      <h2 className="num font-bold text-[32px] leading-none">{matchName(m,n)}</h2>
      <span className="num text-text-secondary">{longClock(m.start)}</span>
      <div className="ml-auto max-[1119px]:hidden">{children}</div>
    </div>
    {m.teams && <div className="grid grid-cols-2 gap-3 mt-4 max-[1119px]:hidden">
      {(["Red","Blue"] as const).map((side,i) => <div key={side} className="bg-inset rounded-panel p-3">
        <h3 className={"font-semibold text-[13px] "+(i ? "text-blue" : "text-red")}>{side}</h3>
        <p className="num text-xl font-semibold mt-1 flex flex-wrap gap-x-4">{m.teams!.slice(i*2,i*2+2).map((t,k) => <span key={k}>{t || "?"}</span>)}</p>
      </div>)}
    </div>}
    {notes.map(x => <p key={x.short} className="mt-3 text-[13px] text-text-body"><b className="font-semibold text-review-text">{x.short}.</b> {x.long}</p>)}
    {m.named_by === "time" && <p className="mt-3 text-[13px] text-text-secondary">Named by its place in the schedule. The team numbers on the scoreboard couldn’t be read.</p>}
  </section>;
}

/** The whole stream at a glance. A press goes to the nearest match; keyboards and screen readers use the list. */
function Strip({ data, latest, time, on, onPick }: { data: StreamResult; latest: Map<number,VideoJob>; time: number; on: number; onPick(n: number): void }) {
  const end = data.duration_s || data.matches.at(-1)!.start+200, left = (t: number) => t/end*100+"%";
  const hours = Array.from({ length:Math.floor(end/3600)+1 },(_,h) => h);
  return <div aria-hidden className="cursor-pointer select-none" onClick={e => {
    const b = e.currentTarget.getBoundingClientRect(), t = (e.clientX-b.left)/b.width*end;
    onPick(data.matches.reduce((best,m,n) => Math.abs(m.start+80-t) < Math.abs(data.matches[best].start+80-t) ? n : best,0));
  }}>
    <div className="relative h-9 bg-inset rounded-[8px] overflow-hidden">
      {hours.slice(1).map(h => <i key={h} className="absolute inset-y-0 w-px bg-raised" style={{ left:left(h*3600) }}/>)}
      {data.matches.map((m,n) => {
        const s = latest.get(n)?.status;
        return <i key={n} className={"absolute rounded-[1.5px] "+(n === on ? "inset-y-1 bg-primary" : "inset-y-2.5 "+(s === "done" ? "bg-done" : s && s !== "failed" ? "bg-action" : "bg-neutral"))}
          style={{ left:left(m.start), width:`max(3px,${left(160)})` }}/>;
      })}
      <i className="absolute inset-y-0 w-px bg-text" style={{ left:left(time) }}/>
    </div>
    <div className="relative h-4 mt-1 num text-xs text-text-label">{hours.filter(h => h*3600 < end*.96).map(h =>
      <span key={h} className={"absolute "+(h ? "-translate-x-1/2" : "")} style={{ left:left(h*3600) }}>{h}{h ? " h" : ""}</span>)}</div>
  </div>;
}
