import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { boxAt } from "@/lib/overlay";
import { robotName, sides, type Moment, type VisionResult } from "@/lib/vision";

import { loadYT, type YTPlayer } from "@/lib/youtube";

type Controls = { seek(t: number): void; toggle(): void };
export type PlayerRef = RefObject<Controls | null>;

/** A YouTube video. from: the second it starts at. offset: where time 0 is in it. play: a seek also plays. */
export function YouTube({ id, from = 0, offset = 0, play, controls, onTime }: { id: string; from?: number; offset?: number; play?: boolean; controls: PlayerRef; onTime(t: number): void }) {
  const host = useRef<HTMLDivElement>(null);
  const [error,setError] = useState("");
  const live = useRef({ from, onTime }); // the player is made once per video
  useEffect(() => { live.current.onTime = onTime; });
  useEffect(() => {
    const root = host.current!;
    const node = document.createElement("div");
    root.appendChild(node);
    let player: YTPlayer | undefined;
    let ready = false, disposed = false;
    loadYT().then(api => {
      if (disposed) return;
      player = new api.Player(node, { width:"100%", height:"100%", videoId:id,
          playerVars:{ playsinline:1, origin:location.origin, start:Math.floor(live.current.from) },
          events:{
            onReady: () => {
              ready = true;
              controls.current = {
                seek: t => { if (!play) player?.pauseVideo(); player?.seekTo(Math.max(0,t+offset),true); if (play) player?.playVideo(); },
                toggle: () => player?.getPlayerState() === 1 ? player.pauseVideo() : player?.playVideo(),
              };
            },
            onError: () => setError("YouTube couldn’t play this video here."),
          },
        });
    });
    const timer = setInterval(() => {
      // Until it plays, YouTube says 0 whatever second it is going to start at.
      if (ready && player && ![-1,5].includes(player.getPlayerState())) live.current.onTime(player.getCurrentTime()-offset);
    },100);
    const timeout = setTimeout(() => { if (!ready) setError("YouTube didn’t load. Check your connection."); },15000);
    return () => { disposed = true; clearInterval(timer); clearTimeout(timeout); controls.current = null; player?.destroy(); root.replaceChildren(); };
  },[controls,id,offset,play]);
  return <><div ref={host} className="aspect-video min-h-[200px] bg-black rounded-panel overflow-hidden"/>{error && <p role="alert" className="mt-2">{error}</p>}</>;
}

export function Player({ data, video, youtube, time, events, controls, onTime, children }: {
  data: VisionResult; video: string | null; youtube: string | null; time: number;
  events: Moment[]; controls: PlayerRef; onTime(t: number): void; children?: ReactNode;
}) {
  const native = useRef<HTMLVideoElement>(null);
  const [error,setError] = useState("");
  const [layers,setLayers] = useState({ Field:true, Hives:true, Robots:true, "Ball paths":true });
  const offset = data.video_offset_s;
  useEffect(() => {
    const el = native.current;
    if (!el) return;
    controls.current = {
      seek: t => { el.pause(); el.currentTime = Math.max(0,t+offset); },
      toggle: () => el.paused ? void el.play().catch(() => setError("Playback unavailable.")) : el.pause(),
    };
    let frame = 0;
    let last = 0;
    function tick() {
      if (!el) return;
      if (performance.now()-last >= 50) {
        last = performance.now();
        onTime(el.currentTime-offset);
      }
      if (!el.paused) frame = requestAnimationFrame(tick);
    }
    const start = () => { cancelAnimationFrame(frame); tick(); };
    el.addEventListener("play",start);
    return () => { controls.current = null; cancelAnimationFrame(frame); el.removeEventListener("play",start); };
  },[controls,offset,onTime]);

  const { width:w, height:h, frames = [] } = data;
  const current = frames.length === 1 ? frames[0] : frames.findLast(f => f.t <= time && time-f.t < .5);
  const drawing = <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 w-full h-full pointer-events-none" fill="none" strokeWidth={w/420}>
    <title>Tracked field, hive openings, robots and ball paths</title>
    {layers.Field && current?.field && <polygon points={current.field.join(" ")} stroke="white" opacity=".8"/>}
    {layers.Hives && sides.map(side => current?.hives?.[side] && <polygon key={side} points={current.hives[side].join(" ")} stroke={`var(--color-${side})`}/>)}
    {layers.Robots && data.robots?.map(r => {
      const box = boxAt(r.boxes ?? [],time);
      if (!box) return null;
      const [,x,y,x2,y2] = box;
      return <g key={r.slot} stroke={`var(--color-${r.alliance})`}>
        <rect x={x} y={y} width={x2-x} height={y2-y} rx={10}/>
        <text x={x} y={y-9} fill="white" stroke="black" paintOrder="stroke" fontSize={w/36}>{robotName(data,r.slot)}</text>
      </g>;
    })}
    {layers["Ball paths"] && events.map(e => {
      if (!e.pts?.length || time < e.pts[0][0] || time > e.pts.at(-1)![0]+.5) return null;
      const trail = e.pts.filter(([t]) => t <= time);
      const [,x,y] = trail.at(-1)!;
      return <g key={e.id}><polyline points={trail.map(([,a,b]) => a+","+b).join(" ")} stroke="var(--color-flower)"/>
        <circle cx={x} cy={y} r={w/155} fill="var(--color-flower)" stroke="black"/></g>;
    })}
  </svg>;
  return <div>
    {youtube && <YouTube id={youtube} from={data.video_from_s} offset={offset} controls={controls} onTime={onTime}/>}
    {youtube && children}
    {(youtube || !video) && <p className="lbl mt-4 mb-2">Field view</p>}
    <div className="relative overflow-hidden rounded-panel bg-inset" style={{ aspectRatio:w/h }}>
      {!youtube && video && <video ref={native} className="w-full h-full" controls playsInline preload="metadata" src={video}
        onError={() => setError("Replay unavailable. You can still check events.")}
        onTimeUpdate={e => onTime(e.currentTarget.currentTime-offset)} onSeeked={e => onTime(e.currentTarget.currentTime-offset)}/>}
      {drawing}
      {(youtube || !video) && !current?.field && !current?.hives && !data.robots.some(r => boxAt(r.boxes ?? [],time)) &&
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-text-secondary">Nothing tracked at this moment.</p>}
    </div>
    {error && <p role="alert" className="mt-2">{error}</p>}
    {!youtube && children}
    {(frames.length > 0 || data.robots.length > 0) && <div className="flex flex-wrap gap-x-4 mt-2 text-text-body">
      {(Object.keys(layers) as (keyof typeof layers)[]).map(key =>
        <label className="flex gap-1.5 items-center h-10 cursor-pointer" key={key}>
          <input type="checkbox" className="accent-primary size-4" checked={layers[key]} onChange={() => setLayers({ ...layers,[key]:!layers[key] })}/>{key}
        </label>)}
    </div>}
  </div>;
}

