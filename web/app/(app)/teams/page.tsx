import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { hasDb, listTeams } from "@/lib/db";
import { PageTitle } from "@/components/ui";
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
  return (
    <>
      <PageTitle sub="Every FTC team in the world by season, then the teams we've recorded on video.">Teams</PageTitle>
      <ScoutLeaderboard />
      {hasDb() && <>
      <h2 className="mt-8 mb-1 text-[15px] font-semibold">From our videos</h2>
      <p className="mb-3 text-[13px] text-text-secondary">Per-match averages from vision. Sorted by estimated points (pollen 2.5, nectar 5).</p>
      <div className="card overflow-x-auto">
        <table className="data">
          <thead>
            <tr><th>Team</th><th>Matches</th><th>Est. pts</th><th>Launched</th><th>Scored</th><th>Accuracy</th><th>Pollen / Nectar</th><th>Leave</th><th>Park</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.team}>
                <td>
                  <Link className="num text-link" href={`/t/${r.team}`}>{r.team}</Link>
                  {r.scores_nectar && <span className="ml-2 text-xs text-label">Nectar ✓</span>}
                </td>
                <td className="num">{r.matches}</td>
                <td className="num">{r.points == null ? "[—]" : f1(r.points)}</td>
                <td className="num">{f1(r.launched)}</td>
                <td className="num">{f1(r.scored)}</td>
                <td className="num">{r.launched ? `${Math.round((100 * r.scored) / r.launched)}%` : "[—]"}</td>
                <td className="num">{f1(r.launched_pollen)} / {f1(r.launched_nectar)}</td>
                <td className="num">{rate(r.leave_rate)}</td>
                <td className="num">{rate(r.park_rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-5 text-text-body">No teams yet. Sync some processed matches.</p>}
      </div>
      </>}
    </>
  );
}
