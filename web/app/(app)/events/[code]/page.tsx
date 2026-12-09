import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadEvent } from "@/lib/fixtures/event";
import { EventHeader, PageSkeleton, Stat } from "@/components/app/EventHeader";
import { Delta, MiniCols, ProbBar, StackBar, StackLegend, TierPill } from "@/components/app/charts";

export const generateStaticParams = async () => [{ code: "USCANOBEQ" }];

export default function Page({ params }: PageProps<"/events/[code]">) {
  return <Suspense fallback={<PageSkeleton />}><Favorites params={params} /></Suspense>;
}

async function Favorites({ params }: { params: PageProps<"/events/[code]">["params"] }) {
  const { code } = await params;
  if (code !== "USCANOBEQ") notFound();
  const e = loadEvent(10);
  const maxEpa = Math.max(...e.teams.map((t) => Math.max(t.auto, 0) + Math.max(t.teleop, 0)));
  const maxScore = Math.max(...e.teams.flatMap((t) => t.scores));
  const fav = e.teams[0];
  const done = e.matches.filter((m) => m.played);
  const next = e.matches.find((m) => !m.played)!;
  const closest = e.matches.filter((m) => !m.played).sort((a, b) => Math.abs(a.pRed - 0.5) - Math.abs(b.pRed - 0.5))[0];

  return (
    <>
      <EventHeader e={e} tab="favorites" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6 md:mb-8">
        <Stat label="Favorite" value={fav.n} sub={`${Math.round(fav.pTop4 * 100)}% to finish top 4`} />
        <Stat label="Prediction accuracy" value={`${Math.round(e.accuracy! * 100)}%`} sub={`${done.filter((m) => m.correct).length} of ${done.length} played matches`} />
        <Stat label="Up next" value={`Q${next.n}`} sub={`Red ${Math.round(next.pRed * 100)}% to win`} />
        <Stat label="Closest upcoming" value={`Q${closest.n}`} sub={`${Math.round(Math.max(closest.pRed, 1 - closest.pRed) * 100)}–${Math.round(Math.min(closest.pRed, 1 - closest.pRed) * 100)} toss-up`} />
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 md:px-5 pt-4 pb-3">
          <h2 className="text-[15px] font-semibold">Teams by EPA</h2>
          <StackLegend />
        </div>

        {/* Desktop table */}
        <table className="data hidden md:table">
          <thead>
            <tr>
              <th className="w-10">#</th><th>Team</th><th className="text-right">EPA</th><th className="w-[22%]">Auto · Teleop</th>
              <th>Form</th><th className="text-right">Now</th><th className="text-right">Predicted</th><th>P(top 4)</th>
            </tr>
          </thead>
          <tbody>
            {e.teams.map((t, i) => (
              <tr key={t.n}>
                <td className="num text-text-label">{i + 1}</td>
                <td>
                  <div className="flex items-center gap-3">
                    <span className="num font-medium w-12">{t.n}</span>
                    <span className="text-text-body truncate max-w-[180px]">{t.name}</span>
                    <TierPill tier={t.tier} />
                  </div>
                </td>
                <td className="num text-right text-[15px] font-medium">{t.epa.toFixed(1)}</td>
                <td><StackBar auto={t.auto} teleop={t.teleop} max={maxEpa} /></td>
                <td><span className="inline-flex items-center gap-2"><MiniCols values={t.scores} max={maxScore} /><span className="num text-[12px] text-text-secondary">{t.w}–{t.l}</span></span></td>
                <td className="num text-right text-text-secondary">{t.rankNow ?? "—"}</td>
                <td className="text-right"><span className="inline-flex items-center gap-2"><span className="num">{t.predRank.toFixed(1)}</span><span className="w-7 text-left"><Delta from={t.rankNow} to={t.predRank} /></span></span></td>
                <td><ProbBar p={t.pTop4} /></td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Phone list */}
        <ul className="md:hidden">
          {e.teams.map((t, i) => (
            <li key={t.n} className="px-4 py-3.5 border-t border-divider">
              <div className="flex items-center gap-3">
                <span className="num text-[12px] text-text-label w-4">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="num font-semibold">{t.n}</span><TierPill tier={t.tier} />
                  </div>
                  <div className="text-[13px] text-text-secondary truncate">{t.name}</div>
                </div>
                <div className="text-right">
                  <div className="num text-[20px] font-semibold leading-none">{t.epa.toFixed(1)}</div>
                  <div className="label mt-1">EPA</div>
                </div>
              </div>
              <div className="mt-3 pl-7"><StackBar auto={t.auto} teleop={t.teleop} max={maxEpa} height={6} /></div>
              <div className="mt-2.5 pl-7 flex items-center justify-between text-[12px] text-text-secondary">
                <span>Rank <span className="num text-text">{t.rankNow ?? "—"}</span> → <span className="num text-text">{t.predRank.toFixed(1)}</span> <Delta from={t.rankNow} to={t.predRank} /></span>
                <span className="inline-flex items-center gap-1.5">Top 4 <ProbBar p={t.pTop4} width={44} /></span>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <p className="label mt-4 leading-relaxed">
        Predicted rank and P(top 4) from 4,000 simulations of the remaining {e.matches.length - e.played} quals. EPA model after{" "}
        <Link href="/methodology" className="text-link">statcube</Link>. Mockup data: NorCal Berkeley QT, cut after Q{e.played}.
      </p>
    </>
  );
}
