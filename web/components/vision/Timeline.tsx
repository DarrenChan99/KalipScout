import { useMemo } from "react";
import { AUTO_END, MATCH_END, TELEOP_START } from "@/lib/game";
import { clock, needsCheck, sides, type Reviewed } from "@/lib/vision";

const STEP = 2; // seconds per column; balls in the same column stack, so a volley can still be counted
const left = (t: number) => Math.min(100,Math.max(0,t/MATCH_END*100))+"%";

const flag = <i className="absolute top-0 left-1/2 -translate-x-1/2 border-x-[6px] border-x-transparent border-t-[8px] border-t-text"/>;

export function Timeline({ events, time, onSeek }: { events: Reviewed[]; time: number; onSeek(t: number): void }) {
  const lanes = useMemo(() => {
    const lane = sides.map(side => {
      const kept = events.filter(e => e.alliance === side && e.correction?.action !== "wrong");
      const heights: number[] = [];
      const balls = kept.filter(e => e.kind === "score").map(e => {
        const col = Math.floor(Math.min(MATCH_END-STEP,Math.max(0,e.t))/STEP);
        heights[col] = (heights[col] ?? 0)+1;
        return { id:e.id, check:needsCheck(e), inferred:e.inferred, col, row:heights[col]-1 };
      });
      return { side, balls, tips: kept.filter(e => e.kind === "tip") };
    });
    const rows = Math.max(8,...lane.flatMap(l => l.balls.map(b => b.row+1)));
    return lane.map(({ side,balls,tips }) => <div key={side} className="mt-3">
      <p className="text-[13px] mb-1"><b className={"capitalize font-semibold "+(side === "red" ? "text-red" : "text-blue")}>{side}</b>
        <span className="text-text-secondary"> · {balls.length} {balls.length === 1 ? "ball" : "balls"} · {tips.length} {tips.length === 1 ? "tip" : "tips"}</span></p>
      <div className="relative h-14 bg-inset rounded-[6px] overflow-hidden">
        <div className="absolute inset-y-0 bg-raised" style={{ left:left(AUTO_END), width:left(TELEOP_START-AUTO_END) }}/>
        {balls.map(b => <i key={b.id} className={"absolute rounded-[1.5px] "+(b.check ? "bg-review" : side === "red" ? "bg-red" : "bg-blue")+(b.inferred ? " opacity-40" : "")}
          style={{ left:left(b.col*STEP), width:`calc(${left(STEP)} - 1px)`, bottom:b.row/rows*100+"%", height:`calc(${100/rows}% - 1px)` }}/>)}
        {tips.map(e => <span key={e.id} className="absolute inset-y-0 w-[3px] -ml-px bg-text" style={{ left:left(e.t) }}>{flag}</span>)}
      </div>
    </div>);
  },[events]);
  const at = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    onSeek(Math.min(1,Math.max(0,(e.clientX-b.left)/b.width))*MATCH_END);
  };
  const now = Math.min(MATCH_END,Math.max(0,time));
  return <section className="card p-4 mt-4">
    <div className="flex items-baseline justify-between">
      <h2 className="font-semibold text-lg">Match timeline</h2>
      <span className="num text-text-secondary"><span className="text-link">{clock(time)}</span> / {clock(MATCH_END)}</span>
    </div>
    {/* Arrow keys and Space come from the page's own shortcuts. */}
    <div role="slider" tabIndex={0} aria-label="Match time" aria-valuemin={0} aria-valuemax={MATCH_END}
      aria-valuenow={Math.round(now)} aria-valuetext={clock(now)}
      className="relative cursor-pointer select-none touch-pan-y rounded-[6px] outline-offset-4 outline-action focus-visible:outline-2"
      onPointerDown={e => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); }}
      onKeyDown={e => { if (e.key === "Home" || e.key === "End") { e.preventDefault(); onSeek(e.key === "Home" ? 0 : MATCH_END); } }}>
      <div className="relative h-5 mt-2 -mb-2 text-xs text-text-label">
        <span>Auto</span><span className="absolute" style={{ left:left(TELEOP_START) }}>Teleop</span>
      </div>
      {lanes}
      <div className="absolute inset-y-0 w-0.5 -ml-px bg-primary pointer-events-none" style={{ left:left(now) }}>
        <i className="absolute -top-1 left-1/2 -translate-x-1/2 size-3 rounded-full bg-primary"/>
      </div>
    </div>
    <div className="relative h-5 mt-1 num text-xs text-text-label" aria-hidden>
      {[0,30,60,90,120,MATCH_END].map(t => <span key={t} className={"absolute "+(t === MATCH_END ? "-translate-x-full" : t ? "-translate-x-1/2" : "")} style={{ left:left(t) }}>{clock(t)}</span>)}
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs text-text-secondary">
      <span className="flex items-center gap-1.5"><i className="w-1.5 h-2.5 rounded-[1.5px] bg-review"/>Ball to check</span>
      {events.some(e => e.inferred) && <span className="flex items-center gap-1.5"><i className="w-1.5 h-2.5 rounded-[1.5px] bg-text opacity-40"/>Hidden ball, worked out from the hive</span>}
      <span className="flex items-center gap-1.5"><i className="relative w-3 h-3"><i className="absolute inset-y-0 left-1/2 -ml-px w-[3px] bg-text"/>{flag}</i>Hive tip</span>
      <span className="flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[2px] bg-raised ring-1 ring-control-border"/>8 s transition</span>
    </div>
  </section>;
}
