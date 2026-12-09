import Link from "next/link";
import { hasDb, listTeams } from "@/lib/db";
import { NoDb, PageTitle } from "@/components/ui";

const f1 = (n: number) => n.toFixed(1);
const rate = (r: number | null) => (r == null ? "[—]" : `${Math.round(r * 100)}%`);

export default async function Teams() {
  if (!hasDb()) return <NoDb />;
  const rows = await listTeams();
  return (
    <>
      <PageTitle sub="Per-match averages from vision. Sorted by balls launched.">Teams</PageTitle>
      <div className="card overflow-x-auto">
        <table className="data">
          <thead>
            <tr><th>Team</th><th>Matches</th><th>Launched</th><th>Scored</th><th>Accuracy</th><th>Pollen / Nectar</th><th>Leave</th><th>Park</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.team}>
                <td><Link className="num text-link" href={`/t/${r.team}`}>{r.team}</Link></td>
                <td className="num">{r.matches}</td>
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
    </>
  );
}
