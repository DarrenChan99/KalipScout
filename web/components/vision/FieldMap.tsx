import { useMemo, useState } from "react";
import { Field } from "@/components/Field";
import { AUTO_END, MATCH_END, TELEOP_START } from "@/lib/game";
import { likely, robotName, running, trail, type Reviewed, type VisionResult, type VisionRobot } from "@/lib/vision";
import type { Slot } from "@/lib/types";

const PLAY_MIN = (AUTO_END+MATCH_END-TELEOP_START)/60;

export function FieldMap({ data, robots, events, time }: { data: VisionResult; robots: VisionRobot[]; events: Reviewed[]; time: number }) {
  const [picked,setPicked] = useState<Slot | null>(null);
  const [whole,setWhole] = useState(false);
  const shown = robots.filter(r => !picked || r.slot === picked);
  const full = useMemo(() => new Map(robots.map(r => [r.slot,trail(r.samples,0,MATCH_END).lines])),[robots]);
  const totals = useMemo(() => running(events,Infinity),[events]);
  const unclear = totals("red","score",null).length+totals("blue","score",null).length;
  const live = shown.map(r => ({ r, ...trail(r.samples,time-10,Math.max(0,time)) }));
  const color = (r: VisionRobot) => `var(--color-${r.alliance})`;
  const second = (r: VisionRobot) => r.slot[1] === "2";
  const spots = shown.some(r => r.patterns?.shot_spots?.length);

  return <section className="card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
      <h2 className="font-semibold text-lg">Where they drove</h2>
      <div className="seg">
        <button aria-pressed={!whole} onClick={() => setWhole(false)}>Last 10 s</button>
        <button aria-pressed={whole} onClick={() => setWhole(true)}>Whole match</button>
      </div>
    </div>
    <div className="flex flex-wrap gap-5">
      <div className="flex-[1_1_280px] max-w-[440px] mx-auto">
        <Field size={440}
          paths={live.flatMap(({ r,lines }) => (whole ? full.get(r.slot)! : lines).map(pts =>
            ({ pts, color:color(r), dashed:second(r), opacity: !whole ? .9 : picked ? .7 : .3, start:false as const })))}
          dots={shown.flatMap(r => (r.patterns?.shot_spots ?? []).map(s =>
            ({ x:s.x, y:s.y, r:Math.min(12,2+Math.sqrt(s.balls)*1.5), color:color(r), filled:true, title:`${robotName(data,r.slot)}: ${s.balls} balls from here` })))}
          markers={live.flatMap(({ r,at }) => at ? [{ x:at.x, y:at.y, label:data.teams[r.slot] || r.slot, alliance:r.alliance, faded:!at.seen }] : [])}/>
        <p className="text-center text-xs text-text-label mt-1">Audience</p>
      </div>
      <div className="flex-[1_1_210px] min-w-0">
        <div className="flex items-baseline justify-between px-3 mb-1 text-xs text-text-secondary"><span>Full match</span><span>Likely total</span></div>
        <button aria-pressed={!picked} onClick={() => setPicked(null)}
          className={"w-full text-left px-3 h-10 rounded-control font-semibold "+(picked ? "hover:bg-row-hover" : "bg-selected text-selected-text")}>All robots</button>
        {robots.map(r => {
          const balls = totals(r.alliance,"score",r.slot).length, p = r.patterns, guess = likely(totals(r.alliance,"score"),totals(r.alliance,"score"),r.slot), on = picked === r.slot;
          return <button key={r.slot} aria-pressed={on} onClick={() => setPicked(on ? null : r.slot)}
            className={"flex items-center gap-3 w-full text-left px-3 py-2 mt-1 rounded-control "+(on ? "bg-selected" : "hover:bg-row-hover")}>
            <svg width="20" height="4" aria-hidden className="shrink-0"><line x1="1" x2="19" y1="2" y2="2" stroke={color(r)} strokeWidth="3" strokeLinecap="round" strokeDasharray={second(r) ? "4 5" : undefined}/></svg>
            <span className="flex-1 min-w-0">
              <span className="num font-semibold">{robotName(data,r.slot)}</span>
              {!data.teams[r.slot] && <span className="ml-2 text-xs text-text-secondary">Team not read</span>}
              <span className="block text-[13px] text-text-secondary">{balls} seen{p?.distance_ft != null && ` · ${Math.round(p.distance_ft)} ft driven`}</span>
              <span className="block text-[13px] text-text-secondary">
                {p?.cycle_s != null ? `${Math.round(p.cycle_s)} s per cycle` : `${guess != null ? "≈" : ""}${((guess ?? balls)/PLAY_MIN).toFixed(1)} balls a minute`}
              </span>
            </span>
            <span className="num text-xl font-semibold">{guess != null ? <><span className="text-text-secondary font-normal mr-0.5" aria-label="about">≈</span>{guess}</> :
              <span className="text-text-secondary font-normal" aria-label="Too few seen balls to estimate">–</span>}</span>
          </button>;
        })}
        <div className="px-3 mt-3 space-y-1 text-xs text-text-secondary">
          {unclear > 0 && <p>Likely totals share out {unclear} {unclear === 1 ? "ball" : "balls"} with no clear shooter.</p>}
          {spots && <p>Circles show where balls were shot from. Bigger means more balls.</p>}
          <p>A faded robot is out of view, at its last known spot.</p>
        </div>
      </div>
    </div>
  </section>;
}
