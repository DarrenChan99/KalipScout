import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { hasDb, listTeams } from "@/lib/db";
import { epaColor } from "@/scout/lib/sim";
import { ScoutLeaderboard } from "@/scout/Root";

const f1 = (n: number) => n.toFixed(1);
const rate = (r: number | null) => (r == null ? "[—]" : `${Math.round(r * 100)}%`);

// The (app) layout has no Suspense around pages; DB reads at request time need one under cacheComponents.
export default function Page() {
  return <Suspense><Teams /></Suspense>;
}

async function Teams() {
  await connection(); // DB rows change at runtime: never prerender a build-time snapshot
  // World leaderboard first (FTCScout, any season); then our own vision numbers, when there's a database.
  const rows = hasDb() ? await listTeams() : [];
  const top = Math.max(1, ...rows.map((r) => r.points ?? 0));
  const matches = rows.reduce((a, r) => a + r.matches, 0);
  const num = "num text-right";
  return (
    <>
      <header className="mb-6 md:mb-7">
        <div className="text-[14px] text-text-label">World leaderboard · our videos</div>
        <h1 className="mt-2.5 text-[44px] md:text-[60px] font-extrabold display leading-none tracking-[-0.04em]">Teams</h1>
        <p className="mt-3 text-[15px] text-text-secondary">Every FTC team in the world by season, then the teams we've recorded on video.</p>
      </header>
      <ScoutLeaderboard />
      {hasDb() && (
      <section className="card !rounded-3xl mt-8" aria-label="Vision stats by team">
        <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 px-5 py-[18px]">
          <h2 className="text-[22px] font-bold display">From our videos</h2>
          <span className="text-[14px] text-text-secondary"><b className="num text-text">{rows.length}</b> teams · <b className="num text-text">{matches}</b> matches processed</span>
        </div>
        <div className="overflow-x-auto">
          <table className="data teams">
            <thead>
              <tr>
                <th>Team</th><th className="!text-right">Matches</th><th className="!text-right !text-primary">Est. pts ▾</th><th className="!text-right">Launched</th>
                <th className="!text-right">Scored</th><th>Accuracy</th><th>Pollen / Nectar</th><th className="!text-right">Leave</th><th className="!text-right">Park</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const acc = r.launched ? Math.round((100 * r.scored) / r.launched) : null;
                return (
                  <tr key={r.team}>
                    <td>
                      <Link className="num text-[16px] font-semibold text-text hover:text-link" href={`/t/${r.team}`}>{r.team}</Link>
                      {r.scores_nectar && <span className="ml-3 text-[12px] font-bold text-primary">Nectar ✓</span>}
                    </td>
                    <td className={`${num} text-text-secondary`}>{r.matches}</td>
                    <td className="text-right">
                      {r.points == null ? <span className="num">[—]</span>
                        : <span className="inline-block px-2.5 py-1 rounded-[10px] num text-[18px] font-extrabold text-on-primary" style={{ background: epaColor((100 * r.points) / top) }}>{f1(r.points)}</span>}
                    </td>
                    <td className={num}>{f1(r.launched)}</td>
                    <td className={num}>{f1(r.scored)}</td>
                    <td>
                      {acc == null ? <span className="num">[—]</span> : (
                        <span className="flex items-center gap-2">
                          <span className="w-14 h-2 rounded bg-[#2A2A31] overflow-hidden"><i className="block h-full bg-data" style={{ width: `${Math.min(100, acc)}%` }} /></span>
                          <span className="num text-[14px]">{acc}%</span>
                        </span>
                      )}
                    </td>
                    <td className="num text-[15px]"><b>{f1(r.launched_pollen)}</b> <span className="text-[#5A5A63]">/</span> <b className="text-primary">{f1(r.launched_nectar)}</b></td>
                    <td className={`${num} text-text-body`}>{rate(r.leave_rate)}</td>
                    <td className={`${num} text-text-body`}>{rate(r.park_rate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-5 text-text-body">No teams yet. Sync some processed matches.</p>}
        </div>
        <p className="px-5 py-3.5 text-[13px] text-text-label">Counts come from the Mac worker. Open a team for its matches and shot clips.</p>
      </section>
      )}
    </>
  );
}
