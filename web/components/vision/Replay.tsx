import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applyCorrections, clock, likely, moments, needsCheck, robotName, running, sides, youtubeId,
  type Correction, type Corrections, type Reviewed, type VideoJob, type VisionResult } from "@/lib/vision";
import type { Alliance, Slot } from "@/lib/types";
import { FieldMap } from "./FieldMap";
import { Player, type PlayerRef } from "./Player";
import { Timeline } from "./Timeline";

const names = { score:"Scored", launch:"Launch", tip:"Hive tip", miss:"Miss", bounce_out:"Bounce out", pickup:"Pickup", leave:"Leave", park:"Park" };
const ink = { red:"text-red", blue:"text-blue" };

export function Replay({ data, job, video }: { data: VisionResult; job: VideoJob; video: string | null }) {
  const router = useRouter();
  const controls: PlayerRef = useRef(null);
  const key = "vision:"+job.id+":"+data.event+":"+data.match;
  const [time,setTime] = useState(-data.video_offset_s);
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
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") jump(Math.max(-data.video_offset_s,time+(e.key === "ArrowLeft" ? -5 : 5)));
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

  const toCheck = (list: Reviewed[]) => {
    const n = list.filter(needsCheck).length;
    return n > 0 && n+" to check";
  };
  function total(list: Reviewed[], big = false) {
    return <button className="num hover:text-link disabled:text-text-secondary" disabled={!list.length}
      onClick={() => seek(list.at(-1)!)} title="Jump to the latest contributing event">
      <span className={big ? "block text-[38px] font-semibold leading-tight" : "font-semibold"}>{list.length}</span>
      {big && <span className="block h-8 text-xs text-review-text">{toCheck(list)}
        {list.some(e => e.inferred) && <span className="block text-text-secondary">{list.filter(e => e.inferred).length} hidden</span>}</span>}
    </button>;
  }
  function row(e: Reviewed, check = false, open = false) {
    const options = data.robots.filter(r => !e.alliance || r.alliance === e.alliance);
    return <div key={e.id} className={"py-2 px-3 rounded-control "+(selected === e.id ? "bg-selected" : "hover:bg-row-hover")}>
      <button className="flex items-center w-full gap-2 text-left min-h-9" onClick={() => seek(e)}>
        <span className="num text-link text-[13px] w-11 shrink-0">{clock(e.t)}</span>
        <span className="flex-1"><span className={e.correction?.action === "wrong" ? "line-through" : "font-semibold"}>{names[e.kind]}</span>
          <span className={"ml-2 first-letter:uppercase inline-block "+(e.alliance ? ink[e.alliance] : "")}>{e.slot ? robotName(data,e.slot) : e.alliance ?? "Alliance unclear"}</span>
          {e.kind !== "tip" && !e.slot && <span className="text-text-secondary"> · {e.inferred ? "Hidden, worked out from the hive" : "Shooter unclear"}</span>}
        </span>
        {e.correction ? <span className="text-xs text-text-secondary">{e.correction.action === "wrong" ? "Removed" : "Checked"}</span> :
          needsCheck(e) && <span className="text-xs text-review-text">{check && e.conf != null ? Math.round(e.conf*100)+"% sure" : "To check"}</span>}
      </button>
      {(open || selected === e.id || e.correction) && <div className="flex flex-wrap gap-2 pb-2 pt-1">
        {e.correction ? <button className="text-link font-semibold h-8" onClick={() => save(e.id)}>Undo correction</button> : <>
          <button className="btn btn-primary" onClick={() => save(e.id,{action:"accept"})}>Accept</button>
          <button className="btn" onClick={() => save(e.id,{action:"wrong"})}>Wrong</button>
          {e.kind !== "tip" && <select className="rounded-control bg-raised px-2 h-10" aria-label="Reassign robot" value=""
            onChange={ev => save(e.id,{ action:"assign", slot:ev.target.value === "unknown" ? null : ev.target.value as Slot })}>
            <option value="" disabled>Reassign</option>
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
          <select aria-label="Filter events" className="bg-raised rounded-control px-3 h-10" value={filter} onChange={e => { setFilter(e.target.value); setLimit(40); }}>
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
    </header>
    {message && <p role="alert" className="mb-4">{message}</p>}
    {data.error && !fix ? <p className="card p-5">{data.error}</p> :
    <div className="grid min-[1120px]:grid-cols-[minmax(0,1.65fr)_minmax(350px,1fr)] gap-5 items-start">
      <div className="contents min-[1120px]:block min-w-0 space-y-5">
        <div className="min-w-0">
        <Player {...{ data,video,youtube,time,controls }} events={paths} onTime={setTime}>
          {!fix && <Timeline events={reviewed} time={time} onSeek={jump}/>}
        </Player>
        <div className="hidden md:flex gap-4 mt-2 text-text-secondary items-center">
          <button onClick={() => controls.current?.toggle()}>Play / pause <kbd className="kb">Space</kbd></button>
          <button onClick={() => jump(Math.max(-data.video_offset_s,time-5))}>Back 5s <kbd className="kb">←</kbd></button>
          <button onClick={() => jump(time+5)}>Forward 5s <kbd className="kb">→</kbd></button>
        </div>
        </div>
        {!fix && robots.some(r => r.samples?.length) && <div className="min-w-0 order-last"><FieldMap {...{ data,robots,time }} events={reviewed}/></div>}
      </div>
      {fix ? <section className="card p-5 space-y-4">
        <h2 className="text-lg">Needs one fix</h2>
        <p>{fix.message}</p>
        {n === 0 ? <p>Pause at the match start, then save this frame.</p> : <>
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
        <button className="btn btn-primary" disabled={points.length !== n} onClick={sendFix}>Save fix</button>
      </section> : <div className="min-w-0 space-y-5 min-[1120px]:sticky min-[1120px]:top-5 min-[1120px]:max-h-[calc(100vh-40px)] min-[1120px]:overflow-y-auto min-[1120px]:-m-0.5 min-[1120px]:p-0.5">
        <section className="card p-4">
          <div className="flex items-center justify-between mb-4"><h2 className="font-semibold text-lg">Running count</h2><span className="num text-link">{clock(time)}</span></div>
          <div className="grid grid-cols-2 gap-3">
            {sides.map(side => <div key={side} className="bg-inset rounded-panel p-3">
              <h3 className={"capitalize font-semibold "+ink[side]}>{side}</h3>
              <div className="grid grid-cols-2 text-center mt-1">
                {(["score","tip"] as const).map(kind => <div key={kind}>
                  <div className="text-text-secondary text-xs">{kind === "score" ? "Balls" : "Tips"}</div>{total(now(side,kind),true)}
                </div>)}
              </div>
            </div>)}
          </div>
          <table className="mt-4 w-full text-right text-[13px]">
            <thead className="text-text-secondary"><tr><th className="text-left">Robot</th>{launched && <th>Launched</th>}<th>Seen</th><th className="w-20" title="Seen balls plus this robot’s share of the hidden ones">Likely total</th><th className="w-20">To check</th></tr></thead>
            <tbody>{[...sides,null].flatMap(side => {
              const slots: (Slot | null)[] = robots.filter(r => r.alliance === side).map(r => r.slot);
              if ((["score","launch","miss"] as const).some(kind => all(side,kind,null).length)) slots.push(null);
              return slots.map(slot => {
                const balls = now(side,"score",slot);
                const guess = slot && likely(now(side,"score"),all(side,"score"),slot);
                return <tr className="h-8 border-b border-divider last:border-0" key={slot ?? side+"unclear"}>
                  <th className="text-left"><i className="sq" style={{ background:side ? `var(--color-${side})` : "var(--color-neutral)" }}/>
                    {slot ? <span className="num">{robotName(data,slot)}</span> : <span className="font-normal text-text-secondary">Shooter unclear</span>}</th>
                  {launched && <td>{total(launches(side,slot))}</td>}<td>{total(balls)}</td>
                  <td className="num text-text-secondary">{guess != null && guess > 0 ? "~"+guess : ""}</td>
                  <td className="num text-review-text">{balls.filter(needsCheck).length || ""}</td>
                </tr>;
              });
            })}</tbody>
          </table>
        </section>
        {lists}
      </div>}
    </div>}
  </>;
}

