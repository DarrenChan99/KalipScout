import { connection } from "next/server";
import Link from "next/link";
import { hasDb, listMatches } from "@/lib/db";
import { NoDb, PageTitle, Team } from "@/components/ui";
import { pct } from "@/lib/game";

export default async function Matches() {
  await connection(); // DB rows change at runtime: never prerender a build-time snapshot
  if (!hasDb()) return <NoDb />;
  const rows = await listMatches();
  const review = rows.filter((r) => r.flags + r.flagged_shots > 0).length;
  return (
    <>
      <PageTitle sub={`${rows.length} processed · ${review} need review`}>Matches</PageTitle>
      {rows.length === 0 ? (
        <div className="card p-5 text-text-body">
          No matches yet. Process a video with <code className="num">kscout process</code>, then run{" "}
          <code className="num">kscout sync</code>.
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th>Match</th><th>Red</th><th>Blue</th><th>Tips R / B</th><th>Shots</th><th>Scored</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const n = r.flags + r.flagged_shots;
                return (
                  <tr key={`${r.event}/${r.match}`}>
                    <td>
                      <Link className="num text-link" href={`/m/${encodeURIComponent(r.event)}/${encodeURIComponent(r.match)}`}>
                        {r.match}
                      </Link>
                      <span className="text-text-label text-[12px] ml-2">{r.event}</span>
                    </td>
                    <td className="space-x-3"><Team n={r.teams.R1} alliance="red" /><Team n={r.teams.R2} alliance="red" /></td>
                    <td className="space-x-3"><Team n={r.teams.B1} alliance="blue" /><Team n={r.teams.B2} alliance="blue" /></td>
                    <td className="num">{r.tips_red} / {r.tips_blue}</td>
                    <td className="num">{r.shots}</td>
                    <td className="num">{r.scored} <span className="text-text-label">({pct(r.scored, r.shots)})</span></td>
                    <td>
                      {n ? <span className="pill pill-review">Needs review · {n}</span> : <span className="pill pill-done">Done</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
