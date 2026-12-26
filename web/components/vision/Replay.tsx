import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applyCorrections, boardNote, clock, doubtNote, gapNote, likely, moments, needsCheck, robotName, running, sides, viewNote, youtubeId,
  type Correction, type Corrections, type Reviewed, type VideoJob, type VisionResult } from "@/lib/vision";
import type { Alliance, Slot } from "@/lib/types";
import { FieldMap } from "./FieldMap";
import { OfficialCheck } from "./OfficialCheck";
import { Player, type PlayerRef } from "./Player";
import { Timeline } from "./Timeline";

const names = { score:"Scored", launch:"Launch", tip:"Hive tip", miss:"Miss", bounce_out:"Bounce out", pickup:"Pickup", leave:"Leave", park:"Park" };
const ink = { red:"text-red", blue:"text-blue" };

export function Replay({ data, job, video }: { data: VisionResult; job: VideoJob; video: string | null }) {
  const router = useRouter();
  const first = (data.video_from_s ?? 0)-data.video_offset_s; // where playback begins, in match time
  const controls: PlayerRef = useRef(null);
  const key = "vision:"+job.id+":"+data.event+":"+data.match;
  const [time,setTime] = useState(first);
  const [edits,setEdits] = useState<Corrections>({});
  const [message,setMessage] = useState("");
  const [filter,setFilter] = useState("all");
  const [limit,setLimit] = useState(40);
  const [selected,setSelected] = useState("");
  const [points,setPoints] = useState<number[][]>([]);
  const fix = data.fix;
  const youtube = youtubeId(job.url) || data.youtube_id || null;
  const events = useMemo(() => data.error || data.fix ? [] : moments(data),[data]);
  const reviewed = useMemo(() => applyCorrections(events,edits),[events,edits]);
  const paths = useMemo(() => reviewed.filter(e => e.pts && e.correction?.action !== "wrong"),[reviewed]);
  const robots = useMemo(() => data.robots.filter(r => r.team || r.boxes?.length || reviewed.some(e => e.slot === r.slot)),[data,reviewed]);
  const doubt = doubtNote(data);
  const now = running(reviewed,time);
  const all = running(reviewed,Infinity);
  // Launches are optional. A result that only records misses still tells how many were launched.
  const launched = (["launch","miss"] as const).find(kind => events.some(e => e.kind === kind));
  const launches = (side: Alliance | null, slot: Slot | null) => launched === "launch" ? now(side,"launch",slot) :
    [...now(side,"score",slot),...now(side,"miss",slot)].sort((a,b) => a.t-b.t);
  function jump(t: number) {
    setTime(t);
    controls.current?.seek(t);
  }
  function seek(e: Reviewed) {
    setSelected(e.id);
    jump(e.t + .001);
    if (window.innerWidth < 1120) window.scrollTo({ top:0 });
  }
  function save(id: string, edit?: Correction) {
    const next = {...edits};
    if (edit?.action === "assign") {
      const target = events.find(e => e.id === id);
      for (const e of events) {
        if (e.shot_id && e.shot_id === target?.shot_id && next[e.id]?.action === "assign") delete next[e.id];
      }
    }
    if (edit) next[id] = edit;
    else delete next[id];
    setEdits(next);
    try { localStorage.setItem(key,JSON.stringify(next)); setMessage(""); }
    catch { setMessage("Changes only last until this tab closes. Browser storage is full or disabled."); }
  }
  useEffect(() => {
    try { setEdits(JSON.parse(localStorage.getItem(key) || "{}")); }
    catch { setMessage("Couldn’t read local corrections."); }
  },[key]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input,select,textarea,video,button,a,[contenteditable]")) return;
      if (e.key === " ") controls.current?.toggle();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") jump(Math.max(first,time+(e.key === "ArrowLeft" ? -5 : 5)));
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown",keydown);
    return () => window.removeEventListener("keydown",keydown);
  });
  async function sendFix() {
    try {
      const r = await fetch("/api/vision?fix="+job.id,{ method:"POST", body:JSON.stringify({ ...fix, points, video_s:time+data.video_offset_s }) });
      if (!r.ok) throw Error();
      router.push("/vision/videos");
    } catch { setMessage("Couldn’t submit your fix. Try again."); }
  }

  function total(list: Reviewed[], label: string, big = false) {
    return <button className={"num hover:text-link disabled:text-text-secondary "+(big ? "text-[38px] font-semibold leading-tight px-2" : "min-h-9 min-w-9 text-right")}
      disabled={!list.length} onClick={() => seek(list.at(-1)!)} aria-label={`${doubt ? "About " : ""}${list.length} ${label}. Jump to the latest`} title="Jump to the latest">{doubt && <span className="text-text-secondary font-normal mr-0.5">≈</span>}{list.length}</button>;
  }
  function row(e: Reviewed, check = false, open = false) {
    const options = data.robots.filter(r => !e.alliance || r.alliance === e.alliance);
    return <div key={e.id} className={"py-2 px-3 rounded-control "+(selected === e.id ? "bg-selected" : "hover:bg-row-hover")}>
      <button className="flex items-center w-full gap-2 text-left min-h-9" onClick={() => seek(e)}>
        <span className="num text-link text-[13px] w-11 shrink-0">{clock(e.t)}</span>
        <span className="flex-1"><span className={e.correction?.action === "wrong" ? "line-through" : "font-semibold"}>{names[e.kind]}</span>
          <span className={"ml-2 first-letter:uppercase inline-block "+(e.alliance ? ink[e.alliance] : "")}>{e.slot ? robotName(data,e.slot) : e.alliance ?? "Alliance unclear"}</span>
          {e.kind !== "tip" && !e.slot && <span className="text-text-secondary"> · {e.inferred ? "Hidden ball" : "Shooter unclear"}</span>}
        </span>
        {e.correction ? <span className="text-xs text-text-secondary">{e.correction.action === "wrong" ? "Removed" : "Checked"}</span> :
          needsCheck(e) && <span className="text-xs text-review-text">{check && e.conf != null ? Math.round(e.conf*100)+"% sure" : "To check"}</span>}
      </button>
      {(open || selected === e.id || e.correction) && <div className="flex flex-wrap gap-2 pb-2 pt-1">
        {e.correction ? <button className="text-link font-semibold h-8" onClick={() => save(e.id)}>Undo correction</button> : <>
          <button className="btn btn-primary" onClick={() => save(e.id,{action:"accept"})}>Accept</button>
          <button className="btn" onClick={() => save(e.id,{action:"wrong"})}>Wrong</button>
          {e.kind !== "tip" && <select className="rounded-control bg-raised px-2 h-10 border-r-8 border-transparent" aria-label="Change robot" value=""
            onChange={ev => save(e.id,{ action:"assign", slot:ev.target.value === "unknown" ? null : ev.target.value as Slot })}>
            <option value="" disabled>Change robot</option>
            {options.map(r => <option key={r.slot} value={r.slot}>{robotName(data,r.slot)}</option>)}
            <option value="unknown">Shooter unclear</option>
          </select>}
        </>}
      </div>}
    </div>;
  }
  // Playback updates the clock 20 times a second; these lists only change with an edit, a pick or a filter.
  const lists = useMemo(() => {
    const doubts = reviewed.filter(needsCheck);
    const visible = reviewed.filter(e => filter === "all" || (filter === "checked" ? e.correction : e.kind === filter));
    return <>
      <section className="card py-4 px-1">
        <h2 className="px-3 font-semibold text-lg">Check these {doubts.length > 0 && <span className="pill pill-review ml-1">{doubts.length}</span>}</h2>
        <p className="px-3 text-text-secondary text-[13px] mt-1 mb-2">{doubts.length ? "Tap a moment to see it. Changes save in this browser." : "No more flagged moments."}</p>
        {doubts.slice(0,3).map((e,i) => row(e,true,!i))}
      </section>
      <section className="card py-4 px-1">
        <div className="px-3 flex items-center justify-between mb-2">
          <h2 className="font-semibold text-lg">Events</h2>
          <select aria-label="Filter events" className="bg-raised rounded-control pl-3 pr-1 h-10 border-r-8 border-transparent" value={filter} onChange={e => { setFilter(e.target.value); setLimit(40); }}>
            <option value="all">All events</option><option value="score">Scores</option><option value="tip">Tips</option><option value="checked">Corrections</option>
          </select>
        </div>
        <div className="max-h-96 min-[1120px]:max-h-none overflow-auto">{visible.slice(0,limit).map(e => row(e))}
          {visible.length > limit && <button className="text-link p-3" onClick={() => setLimit(limit+40)}>More events</button>}{!visible.length && <p className="p-3">No matching events.</p>}</div>
      </section>
    </>;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- row, seek and save only read what is listed here
  },[reviewed,edits,selected,filter,limit,data]);
  const n = fix?.kind === "field" ? 4 : fix?.kind === "robot" ? 1 : 0;
  return <>
    <header className="flex flex-wrap items-center gap-3 mt-3 mb-5">
      <h1 className="display font-bold text-2xl md:text-3xl break-all">{job.title}</h1>
      {job.sample && <span className="pill pill-review">Sample data · Unreliable counts</span>}
      {job.lost && <p className="w-full text-review-text">{gapNote(job.lost,job.gap ?? 0)}</p>}
      {doubt && <p className="w-full text-review-text">{doubt}</p>}
      {data.views && <p className="w-full text-review-text">{viewNote(data.views)}</p>}
    </header>
    {message && <p role="alert" className="mb-4">{message}</p>}
    {data.error && !fix ? <p className="card p-5">{data.error}</p> :
    <div className="grid min-[1120px]:grid-cols-[minmax(0,1.65fr)_minmax(350px,1fr)] gap-5 items-start">
      <div className="contents min-[1120px]:block min-w-0 space-y-5">
        <div className="min-w-0">
        <Player {...{ data,video,youtube,time,controls }} events={paths} onTime={setTime}>
          {!fix && <Timeline events={reviewed} now={now} time={time} onSeek={jump}/>}
        </Player>
        <div className="hidden md:flex gap-4 mt-2 text-text-secondary items-center">
          <button className="min-h-9 hover:text-text" onClick={() => controls.current?.toggle()}>Play / pause <kbd className="kb">Space</kbd></button>
          <button className="min-h-9 hover:text-text" onClick={() => jump(Math.max(first,time-5))}>Back 5s <kbd className="kb">←</kbd></button>
          <button className="min-h-9 hover:text-text" onClick={() => jump(time+5)}>Forward 5s <kbd className="kb">→</kbd></button>
        </div>
        </div>
        {!fix && robots.some(r => r.samples?.length) && <div className="min-w-0 order-last"><FieldMap {...{ data,robots,time }} events={reviewed}/></div>}
      </div>
      {fix ? <section className="card p-5 space-y-4">
        <h2 className="text-lg">Needs one fix</h2>
        <p>{fix.message}</p>
        {n === 0 ? <p>Play or drag the video to the moment the match starts, then save it.</p> : <>
          <p>{n === 4 ? "Tap near left, near right, far right, then far left." : "Tap the center of "+fix.slot+"."}</p>
          <button className="relative w-full" onClick={e => {
            const b = e.currentTarget.getBoundingClientRect();
            if (points.length < n) setPoints([...points,[(e.clientX-b.left)/b.width*data.width,(e.clientY-b.top)/b.height*data.height]]);
          }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- worker-provided frame */}
            <img src={"/api/vision?id="+job.id+"&frame=1"} alt="Mark the requested location" className="w-full"/>
            {points.map(([x,y],i) => <span key={i} className="absolute rounded-full size-4 bg-primary -translate-1/2" style={{left:x/data.width*100+"%",top:y/data.height*100+"%"}}/>)}
          </button>
          <button className="text-link mr-3" onClick={() => setPoints([])}>Reset</button>
        </>}
        <button className="btn btn-primary" disabled={points.length !== n} onClick={sendFix}>{n ? "Save fix" : "Match starts at "+clock(time+data.video_offset_s)}</button>
      </section> : <div className="min-w-0 space-y-5 min-[1120px]:sticky min-[1120px]:top-5 min-[1120px]:max-h-[calc(100vh-40px)] min-[1120px]:overflow-y-auto min-[1120px]:-m-0.5 min-[1120px]:p-0.5">
        <section className="card p-4">
          <div className="flex items-center justify-between mb-4"><h2 className="font-semibold text-lg">Running count</h2><span className="num text-link">{clock(time)}</span></div>
          <div className="grid grid-cols-2 gap-3">
            {sides.map(side => {
              const balls = now(side,"score"), hidden = balls.filter(e => e.inferred).length, check = balls.filter(needsCheck).length;
              return <div key={side} className="bg-inset rounded-panel p-3">
                <h3 className={"capitalize font-semibold "+ink[side]}>{side}</h3>
                <div className="grid grid-cols-2 text-center mt-1">
                  {(["score","tip"] as const).map(kind => <div key={kind}>
                    <div className="text-text-secondary text-xs">{kind === "score" ? "Balls" : "Tips"}</div>{total(now(side,kind),side+(kind === "score" ? " balls" : " tips"),true)}
                  </div>)}
                </div>
                <p className="mt-1 min-h-9 text-xs text-center text-text-secondary">
                  {balls.length > 0 && <span className="block">{balls.length-hidden} seen{hidden > 0 && ` + ${hidden} hidden`}</span>}
                  {check > 0 && <span className="block text-review-text">{check} to check</span>}
                </p>
              </div>;
            })}
          </div>
          {boardNote(data.scoreboard) && <p className="mt-3 text-[13px] text-text-secondary">{boardNote(data.scoreboard)}</p>}
          <table className="mt-4 w-full text-right text-[13px]">
            <thead className="text-text-secondary align-bottom"><tr>
              <th scope="col" className="text-left font-semibold pb-1">Robot</th>
              <th scope="col" className="font-semibold pb-1 text-text">Likely total<span className="block text-xs font-normal text-text-secondary">estimate</span></th>
              <th scope="col" className="font-semibold pb-1 pl-3">Seen<span className="block text-xs font-normal">on video</span></th>
              {launched && <th scope="col" className="font-semibold pb-1 pl-3">Launched</th>}
              <th scope="col" className="font-semibold pb-1 pl-3">To check<span className="block text-xs font-normal">unsure</span></th>
            </tr></thead>
            <tbody>{[...sides,null].flatMap(side => {
              const slots: (Slot | null)[] = robots.filter(r => r.alliance === side).map(r => r.slot);
              if ((["score","launch","miss"] as const).some(kind => all(side,kind,null).length)) slots.push(null);
              return slots.map(slot => {
                const balls = now(side,"score",slot);
                const seen = balls.filter(e => !e.inferred), hidden = balls.length-seen.length, check = balls.filter(needsCheck);
                const guess = slot && likely(now(side,"score"),all(side,"score"),slot);
                const name = slot ? robotName(data,slot) : "unclear shooter";
                return <tr className="h-12 border-t border-divider" key={slot ?? side+"unclear"}>
                  <th scope="row" className="text-left font-normal"><span className="flex items-center">
                    <i className="sq shrink-0" style={{ background:side ? `var(--color-${side})` : "var(--color-neutral)" }}/>
                    <span className="leading-tight">{slot ? <span className="num font-semibold text-sm">{name}</span> : <span className="text-text-secondary">Shooter unclear</span>}
                      {slot && !data.teams[slot] && <span className="block text-xs text-text-secondary">Team not read</span>}
                      {!slot && hidden > 0 && <span className="block text-xs text-text-secondary">+ {hidden} hidden</span>}</span></span></th>
                  <td className="num text-xl font-semibold">{guess != null ? <><span className="text-text-secondary font-normal mr-0.5" aria-label="about">≈</span>{guess}</> :
                    slot && <span className="text-text-secondary font-normal" aria-label="Too few seen balls to estimate">–</span>}</td>
                  <td>{total(seen,"seen, "+name)}</td>
                  {launched && <td>{total(launches(side,slot),"launched, "+name)}</td>}
                  <td>{check.length > 0 && <button className="num min-h-9 min-w-9 text-right text-review-text hover:underline" onClick={() => seek(check[0])}
                    aria-label={`${check.length} to check, ${name}. Jump to the first`}>{check.length}</button>}</td>
                </tr>;
              });
            })}</tbody>
          </table>
          {robots.length > 0 && <p className="mt-2 pt-3 border-t border-divider text-xs text-text-secondary">Likely total is the robot’s seen balls plus its share of the balls with no clear shooter. Hidden balls were never seen going in; the hive’s tip shows they were there.</p>}
        </section>
        {data.check !== undefined && <OfficialCheck check={data.check} gap={!!job.lost} edited={Object.keys(edits).length > 0}/>}
        {lists}
      </div>}
    </div>}
  </>;
}

