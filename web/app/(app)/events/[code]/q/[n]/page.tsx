import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getEvent, parsePlayed } from "@/lib/ftcscout";
import { PageSkeleton } from "@/components/app/EventHeader";
import { Gaussians, SplitBar, StackBar, StackLegend, TeamChip, TierPill } from "@/components/app/charts";

// Cache Components needs one param to validate the route; any event code renders on demand.
export const generateStaticParams = async () => [{ code: "USCANOBEQ", n: "1" }];

export default function Page({ params, searchParams }: PageProps<"/events/[code]/q/[n]">) {
  return <Suspense fallback={<PageSkeleton />}><MatchOdds params={params} searchParams={searchParams} /></Suspense>;
}

async function MatchOdds({ params, searchParams }: Pick<PageProps<"/events/[code]/q/[n]">, "params" | "searchParams">) {
  const [{ code, n }, sp] = await Promise.all([params, searchParams]);
  const e = await getEvent(code.toUpperCase(), parsePlayed(sp.played));
  const m = e?.matches.find((x) => String(x.n) === n);
  if (!e || !m) notFound();
  const teamName = (k: number) => e.teams.find((t) => t.n === k)?.name ?? String(k);
  const all = [...m.red, ...m.blue].flatMap((k) => e.teams.filter((t) => t.n === k));
  const max = Math.max(1, ...all.map((t) => Math.max(t.auto, 0) + Math.max(t.teleop, 0)));
  const fav = m.pRed >= 0.5 ? "red" : "blue";
  const favP = Math.max(m.pRed, 1 - m.pRed);

  return (
    <>
      <Link href={`/events/${e.code}`} className="pressable inline-flex items-center gap-1 text-[14px] text-link">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m15 18-6-6 6-6" /></svg>
        {e.name}
      </Link>
      <header className="mt-3 mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="label">Qualification · {m.played ? "Final" : "Upcoming"}</div>
          <h1 className="mt-1 text-[30px] md:text-[34px] font-bold display leading-none">Q{m.n}</h1>
        </div>
        {m.played && (
          <span className={`pill ${m.correct ? "pill-done" : "pill-review"}`}>{m.correct ? "✓ Predicted" : "✗ Upset"}</span>
        )}
      </header>

      {/* Hero: who wins */}
      <section className="card p-5 md:p-7">
        <div className="grid grid-cols-2 gap-4">
          {(["red", "blue"] as const).map((a) => {
            const p = a === "red" ? m.pRed : 1 - m.pRed;
            const teams = a === "red" ? m.red : m.blue;
            return (
              <div key={a} className={a === "blue" ? "text-right" : ""}>
                <div className="label">{a === "red" ? "Red" : "Blue"} alliance</div>
                <div className={`num font-semibold leading-none mt-2 text-[44px] md:text-[64px] tracking-tight ${p >= 0.5 ? "text-text" : "text-text-secondary"}`}>
                  {Math.round(p * 100)}<span className="text-[0.5em] text-text-label">%</span>
                </div>
                {m.played && <div className="num mt-1 text-[14px] text-text-secondary">Scored {a === "red" ? m.redScore : m.blueScore}</div>}
              </div>
            );
          })}
        </div>
        <div className="mt-5"><SplitBar pRed={m.pRed} height={12} /></div>
        <div className="mt-5 grid grid-cols-2 gap-4 text-[14px]">
          {(["red", "blue"] as const).map((a) => (
            <ul key={a} className={`space-y-2 ${a === "blue" ? "justify-self-end text-right" : ""}`}>
              {(a === "red" ? m.red : m.blue).map((k) => (
                <li key={k} className={`flex gap-2 ${a === "blue" ? "flex-row-reverse" : ""}`}>
                  <TeamChip n={k} alliance={a} /><span className="hidden sm:inline text-text-secondary truncate">{teamName(k)}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
        <p className="mt-5 text-[13px] text-text-secondary">
          {favP < 0.55 ? "A coin flip." : favP < 0.7 ? `${fav === "red" ? "Red" : "Blue"} is a slight favorite.` : `${fav === "red" ? "Red" : "Blue"} is a clear favorite.`}{" "}
          Expected margin <span className="num text-text">{Math.abs(m.predRed - m.predBlue).toFixed(0)}</span> points.
        </p>
      </section>

      <div className="grid lg:grid-cols-5 gap-4 mt-4">
        <section className="card p-5 lg:col-span-3">
          <h2 className="text-[15px] font-semibold">Predicted score</h2>
          <p className="label mt-0.5 mb-3">Each curve is the alliance's score range: EPA sum ± one standard deviation.</p>
          {/* Two widths so labels stay 12px: SVG text scales with the viewBox */}
          <div className="hidden sm:block"><Gaussians red={{ mean: m.predRed, sd: m.sdRed }} blue={{ mean: m.predBlue, sd: m.sdBlue }} /></div>
          <div className="sm:hidden"><Gaussians red={{ mean: m.predRed, sd: m.sdRed }} blue={{ mean: m.predBlue, sd: m.sdBlue }} width={320} height={170} /></div>
        </section>

        <section className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-[15px] font-semibold">Who brings the points</h2>
            <StackLegend />
          </div>
          <ul className="space-y-3.5">
            {all.map((t) => (
              <li key={t.n}>
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <span className="flex items-center gap-2 min-w-0"><TeamChip n={t.n} alliance={m.red.includes(t.n) ? "red" : "blue"} /><TierPill tier={t.tier} /></span>
                  <span className="num">{t.epa.toFixed(1)}</span>
                </div>
                <div className="mt-1.5"><StackBar auto={t.auto} teleop={t.teleop} max={max} height={6} /></div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card p-5 mt-4 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
        <div>
          <h2 className="text-[15px] font-semibold">Vision stats</h2>
          <p className="text-[13px] text-text-secondary mt-0.5">Nobody has recorded this match yet. Record it to get shots, accuracy and auto paths for all four robots.</p>
        </div>
        <Link href={`/record?event=${e.code}&match=${m.n}`} className="btn btn-primary pressable shrink-0 justify-center">
          <span className="w-2.5 h-2.5 rounded-full bg-white" />Record Q{m.n}
        </Link>
      </section>
    </>
  );
}
