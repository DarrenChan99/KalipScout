"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MatchData, Robot, Sample, Shot } from "@/lib/types";
import { boxAt } from "@/lib/overlay";
import type { RunRow, TruthTap } from "@/lib/db";
import { RunsBar } from "./RunsBar";
import { TruthPanel } from "./TruthPanel";
import { AUTO_END, FLOWER_UNLOCK, MATCH_END, TELEOP_START, fmtT, pct } from "@/lib/game";
import { Field } from "./Field";
import { Card, Team, yesNo } from "./ui";
import { DeleteButton } from "./DeleteButton";

const BALL_HEX = { pollen: "#E8C547", red_nectar: "#F2555A", blue_nectar: "#3B9EFF" } as const;
const ALLIANCE_HEX = { red: "#F2555A", blue: "#3B9EFF" } as const;

function nearest<T extends number[]>(arr: T[], t: number, maxGap: number): T | null {
  // arr sorted by [0] = time
  let lo = 0, hi = arr.length - 1;
  if (hi < 0) return null;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid][0] < t) lo = mid + 1; else hi = mid;
  }
  const best = [arr[lo], arr[lo - 1]].filter(Boolean).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0];
  return Math.abs(best[0] - t) <= maxGap ? best : null;
}

const posAt = (r: Robot, t: number) => nearest<Sample>(r.samples, t, 1.0);

/** `pinned` is set when the video is the worker's cloud copy (Record jobs): pinned copies survive pruning. `admin` shows deletes. */
export type Session = { name: string | null; notes: string | null; runs: RunRow[]; runId: string | null; currentRunId: string | null };

export function MatchReview({ data, flagged, videoUrl, pinned, admin, canDeleteAll, session }: { data: MatchData; flagged: number[]; videoUrl: string | null; pinned?: boolean; admin?: boolean; canDeleteAll?: boolean; session: Session }) {
  const truthApi = `/api/truth/${encodeURIComponent(data.event)}/${encodeURIComponent(data.match)}`;
  const [taps, setTaps] = useState<TruthTap[]>([]);
  useEffect(() => {
    fetch(truthApi).then((r) => (r.ok ? r.json() : { taps: [] })).then((d) => setTaps(d.taps)).catch(() => {});
  }, [truthApi]);
  const [pin, setPin] = useState(pinned);
  async function togglePin() {
    const r = await fetch(`/api/pin/${encodeURIComponent(data.event)}/${encodeURIComponent(data.match)}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pinned: !pin }),
    });
    if (r.ok) setPin(!pin);
  }
  const [t, setT] = useState(0);
  const [rate, setRate] = useState(1);
  const [flags, setFlags] = useState(new Set(flagged));
  const [selected, setSelected] = useState<number | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const off = data.video_offset_s;

  const seek = useCallback((mt: number) => {
    const c = Math.max(0, Math.min(MATCH_END, mt));
    setT(c);
    if (video.current) video.current.currentTime = c + off;
  }, [off]);

  // Smooth playhead while playing (timeupdate only fires ~4 Hz).
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = video.current;
      if (v && !v.paused) setT(v.currentTime - off);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [off]);

  useEffect(() => { if (video.current) video.current.playbackRate = rate; }, [rate]);

  // Redraw the overlay when the video's rendered size changes (metadata load, window resize).
  const [size, setSize] = useState(0);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const ro = new ResizeObserver(() => setSize(v.clientWidth * 10000 + v.clientHeight));
    ro.observe(v);
    return () => ro.disconnect();
  }, []);

  // Overlay: robot boxes + balls in flight, in video pixel space scaled to the element.
  useEffect(() => {
    const c = canvas.current, v = video.current;
    if (!c || !v) return;
    const w = v.clientWidth, h = v.clientHeight;
    c.width = w * devicePixelRatio; c.height = h * devicePixelRatio;
    const ctx = c.getContext("2d")!;
    ctx.setTransform((w / data.width) * devicePixelRatio, 0, 0, (h / data.height) * devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, data.width, data.height);
    const k = data.width / w; // 1 screen px in video px: labels stay readable at any player size
    for (const r of data.robots) {
      const b = boxAt(r.boxes, t);
      if (!b) continue;
      const [, x1, y1, x2, y2] = b;
      ctx.strokeStyle = ALLIANCE_HEX[r.alliance]; ctx.lineWidth = 2 * k;
      ctx.beginPath(); ctx.roundRect(x1, y1, x2 - x1, y2 - y1, 6 * k); ctx.stroke();
      const label = `${r.slot} ${r.team ?? ""}`;
      ctx.font = `500 ${11 * k}px ui-monospace, monospace`;
      const tw = ctx.measureText(label).width + 10 * k;
      ctx.fillStyle = "rgba(8,7,13,.82)"; ctx.fillRect(x1, y1 - 22 * k, tw, 18 * k);
      ctx.fillStyle = "#F4F3F8"; ctx.fillText(label, x1 + 5 * k, y1 - 9 * k);
    }
    for (const s of data.shots) {
      const last = s.pts[s.pts.length - 1][0];
      if (t < s.pts[0][0] || t > last + 0.4) continue;
      const seen = s.pts.filter((p) => p[0] <= t);
      ctx.strokeStyle = BALL_HEX[s.kind]; ctx.lineWidth = 2 * k;
      ctx.beginPath();
      seen.forEach(([, x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      const p = seen[seen.length - 1];
      if (p) { ctx.beginPath(); ctx.arc(p[1], p[2], 6 * k, 0, 7); ctx.stroke(); }
    }
  }, [t, data, size]);

  const shotsBy = useMemo(() => {
    const m: Record<string, Shot[]> = {};
    for (const s of data.shots) (m[s.slot ?? "none"] ??= []).push(s);
    return m;
  }, [data.shots]);

  async function toggleFlag(id: number) {
    const on = !flags.has(id);
    const res = await fetch("/api/flag", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ run_id: session.runId, shot_id: id, on }),
    });
    if (!res.ok) return;
    const next = new Set(flags);
    if (on) next.add(id); else next.delete(id);
    setFlags(next);
  }

  const markers = data.robots.flatMap((r) => {
    const p = posAt(r, t);
    return p ? [{ x: p[1], y: p[2], label: r.slot, alliance: r.alliance, low: r.tracked_pct < 0.7 }] : [];
  });
  const dots = data.shots.flatMap((s) => {
    const r = data.robots.find((x) => x.slot === s.slot);
    const p = r && posAt(r, s.t);
    return p ? [{ x: p[1], y: p[2], color: BALL_HEX[s.kind], filled: s.scored,
      title: `${fmtT(s.t)} ${s.team} ${s.ball} ${s.scored ? "scored" : "missed"}` }] : [];
  });
  const paths = data.robots.map((r) => ({
    pts: r.samples.filter((p) => p[0] <= t).map((p) => [p[1], p[2]] as [number, number]),
    color: ALLIANCE_HEX[r.alliance], opacity: 0.55,
  }));

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <Link href="/" className="text-link text-[12px]">← Matches</Link>
          <h1 className="num text-[28px] font-medium">{session.name ?? data.match}</h1>
          <p className="text-text-label text-[12px]">{data.event}{session.name ? ` · ${data.match}` : ""} · camera {data.camera} · {data.model}</p>
        </div>
        <div className="flex gap-4 text-[14px] pb-1">
          <span className="space-x-3"><Team n={data.teams.R1} alliance="red" /><Team n={data.teams.R2} alliance="red" /></span>
          <span className="space-x-3"><Team n={data.teams.B1} alliance="blue" /><Team n={data.teams.B2} alliance="blue" /></span>
        </div>
      </header>

      <div className="mb-5">
        <RunsBar event={data.event} match={data.match} name={session.name} notes={session.notes} runs={session.runs}
          runId={session.runId} currentRunId={session.currentRunId} canEdit={!!admin} />
      </div>

      <div className="flex flex-wrap gap-5">
        <div className="flex-[999_1_560px] min-w-0 space-y-5">
          <div className="card overflow-hidden">
            {videoUrl ? (
              <div className="relative bg-black">
                <video ref={video} src={videoUrl} className="w-full block" preload="auto" playsInline
                  onLoadedMetadata={() => seek(t)} onSeeked={() => setT((video.current?.currentTime ?? off) - off)} />
                <canvas ref={canvas} className="absolute inset-0 w-full h-full pointer-events-none" />
              </div>
            ) : (
              <div className="aspect-video grid place-items-center text-text-secondary px-6 text-center">
                No video here. Matches analyzed from Record keep a video for the newest 25 matches plus pinned ones;
                older ones were pruned to save storage. Timeline, field and counts below still work.
              </div>
            )}
            <div className="h-[52px] flex items-center gap-3 px-4 bg-[rgba(8,7,13,.82)]">
              {videoUrl && (
                <button className="pressable w-8 h-8 rounded-full bg-text text-canvas grid place-items-center text-[12px]"
                  aria-label="Play or pause" onClick={() => (video.current?.paused ? video.current.play() : video.current?.pause())}>
                  ▶︎
                </button>
              )}
              <span className="num text-[13px] w-16">{fmtT(t)}</span>
              <input type="range" min={0} max={MATCH_END} step={0.1} value={t} aria-label="Match time"
                onChange={(e) => seek(Number(e.target.value))} className="flex-1 accent-[var(--color-action)]" />
              {pin !== undefined && (
                <button onClick={togglePin} aria-pressed={pin} className={`text-[12px] px-2 h-7 rounded ${pin ? "bg-[#262335] text-text" : "text-text-secondary"}`}>
                  {pin ? "Pinned" : "Pin video"}
                </button>
              )}
              {videoUrl && [0.25, 0.5, 1].map((r) => (
                <button key={r} onClick={() => setRate(r)}
                  className={`num text-[12px] px-2 h-7 rounded ${rate === r ? "bg-[#262335] text-text" : "text-text-secondary"}`}>
                  {r}×
                </button>
              ))}
            </div>
          </div>
          {admin && (
            <div className="flex items-center gap-4 flex-wrap -mt-2">
              {pin !== undefined && <DeleteButton api={`/api/vision/match/${encodeURIComponent(data.event)}/${encodeURIComponent(data.match)}?video=only`} label="Delete video, keep data" confirm="Frees cloud storage. Stats, shots and timeline stay." small />}
              {canDeleteAll && <DeleteButton api={`/api/vision/match/${encodeURIComponent(data.event)}/${encodeURIComponent(data.match)}`} then="/teams" label="Delete match results" confirm={`Removes ${data.match} stats for all 4 teams and its video.`} small />}
            </div>
          )}
          <Timeline data={data} t={t} onSeek={seek} flagged={flags} taps={taps} />
          <RobotTable data={data} shotsBy={shotsBy} />
          <TruthPanel api={truthApi} t={t} seek={seek} runs={session.runs} runId={session.runId} taps={taps} setTaps={setTaps} setRate={setRate} />
        </div>

        <div className="flex-[1_1_320px] max-w-[380px] space-y-5">
          <Card title="Field at playhead">
            <Field markers={markers} dots={dots} paths={paths} size={340} />
            <p className="text-[12px] text-text-label mt-2">Dots: shot origins. Filled = scored, ring = missed.</p>
          </Card>
          {data.flags.length > 0 && (
            <Card title={`Needs review · ${data.flags.length}`}>
              <ul className="space-y-2 text-text-body">
                {data.flags.map((f, i) => (
                  <li key={i}><button className="text-left hover:text-text" onClick={() => seek(f.t)}>
                    <span className="num text-text-label mr-2">{fmtT(f.t)}</span>{f.msg}</button></li>
                ))}
              </ul>
            </Card>
          )}
          <Card title={`Shots · ${data.shots.length}`}>
            <ul className="max-h-[420px] overflow-y-auto -mx-2">
              {data.shots.map((s) => (
                <li key={s.id} className={`flex items-center gap-2 px-2 h-10 rounded ${selected === s.id ? "bg-selected" : ""}`}>
                  <button className="flex-1 flex items-center gap-2 text-left" onClick={() => { setSelected(s.id); seek(s.t - 0.5); }}>
                    <span className="num text-text-label w-12">{fmtT(s.t)}</span>
                    <span className="w-2 h-2 rounded-full" style={{ background: BALL_HEX[s.kind] }} />
                    <span className="num w-14">{s.team ?? "[—]"}</span>
                    <span className="text-text-secondary w-14">{s.ball}</span>
                    <span className={s.scored ? "text-done-text" : "text-text-label"}>{s.scored ? "scored" : "missed"}</span>
                  </button>
                  <button onClick={() => toggleFlag(s.id)} aria-pressed={flags.has(s.id)}
                    className={`pill ${flags.has(s.id) ? "pill-review" : "pill-queued"}`}>
                    {flags.has(s.id) ? "Flagged" : "Wrong?"}
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

function Timeline({ data, t, onSeek, flagged, taps }: { data: MatchData; t: number; onSeek: (t: number) => void; flagged: Set<number>; taps: TruthTap[] }) {
  const W = 1000, X = (s: number) => (s / MATCH_END) * W;
  return (
    <div className="card p-4">
      <svg viewBox={`0 0 ${W} 56`} className="w-full h-14 cursor-pointer" role="slider" aria-label="Timeline"
        aria-valuemin={0} aria-valuemax={MATCH_END} aria-valuenow={Math.round(t)}
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onSeek(((e.clientX - r.left) / r.width) * MATCH_END); }}>
        <rect x={0} y={22} width={X(AUTO_END)} height={12} fill="var(--color-selected)" />
        <rect x={X(AUTO_END)} y={22} width={X(TELEOP_START) - X(AUTO_END)} height={12} fill="#16141F" />
        <rect x={X(TELEOP_START)} y={22} width={W - X(TELEOP_START)} height={12} fill="var(--color-raised)" />
        <line x1={X(FLOWER_UNLOCK)} x2={X(FLOWER_UNLOCK)} y1={18} y2={38} stroke="var(--color-text-secondary)" />
        {(["red", "blue"] as const).flatMap((a) => data.tips[a].map((tp, i) => (
          <rect key={`${a}${i}`} x={X(tp.t) - 1.5} y={a === "red" ? 4 : 40} width={3} height={12} fill={ALLIANCE_HEX[a]}>
            <title>{`${a} tip ${fmtT(tp.t)} (${Math.round(tp.conf * 100)}%)`}</title>
          </rect>
        )))}
        {data.shots.map((s) => (
          <circle key={s.id} cx={X(s.t)} cy={28} r={2.6} fill={s.scored ? BALL_HEX[s.kind] : "none"}
            stroke={flagged.has(s.id) ? "var(--color-review)" : BALL_HEX[s.kind]} strokeWidth={1} />
        ))}
        {taps.map((p) => (
          <line key={`tap${p.id}`} x1={X(p.t)} x2={X(p.t)} y1={18} y2={22} stroke={p.kind === "scored" ? "var(--color-done-text)" : "var(--color-text-secondary)"} strokeWidth={2}>
            <title>{`truth ${fmtT(p.t)} ${p.kind}${p.slot ? ` ${p.slot}` : ""}`}</title>
          </line>
        ))}
        <line x1={X(t)} x2={X(t)} y1={0} y2={56} stroke="var(--color-text)" strokeWidth={2} />
      </svg>
      <div className="flex justify-between text-[12px] text-text-label mt-1">
        <span>Auto</span><span>Teleop · red tips above, blue below · truth taps as ticks · 1:00 flower unlock line</span><span className="num">2:38</span>
      </div>
    </div>
  );
}

function RobotTable({ data, shotsBy }: { data: MatchData; shotsBy: Record<string, Shot[]> }) {
  const none = shotsBy.none?.length ?? 0;
  return (
    <div className="card overflow-x-auto">
      <table className="data">
        <thead>
          <tr>
            <th>Robot</th><th>Launched P / N</th><th>Scored P / N</th><th>Accuracy</th><th>Auto L / S</th>
            <th>Leave</th><th>Auto park</th><th>Park</th><th>Tracked</th>
          </tr>
        </thead>
        <tbody>
          {data.robots.map((r) => {
            const l = r.launched.pollen + r.launched.nectar, s = r.scored.pollen + r.scored.nectar;
            return (
              <tr key={r.slot}>
                <td><span className="num text-text-label mr-2">{r.slot}</span>
                  {r.team ? <Link href={`/t/${r.team}`} className="text-link"><Team n={r.team} alliance={r.alliance} /></Link> : "[—]"}</td>
                <td className="num">{r.launched.pollen} / {r.launched.nectar}</td>
                <td className="num">{r.scored.pollen} / {r.scored.nectar}</td>
                <td className="num">{pct(s, l)}</td>
                <td className="num">{r.auto_launched} / {r.auto_scored}</td>
                <td>{yesNo(r.leave)}</td><td>{yesNo(r.auto_park)}</td><td>{yesNo(r.teleop_park)}</td>
                <td className={`num ${r.tracked_pct >= 0.9 ? "text-done-text" : "text-review-text"}`}>{pct(r.tracked_pct, 1)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {none > 0 && <p className="text-[12px] text-review-text px-3 py-2">{none} shots not credited to any robot.</p>}
    </div>
  );
}
