import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTeam, hasDb } from "@/lib/db";
import { isLead } from "@/lib/auth";
import { DeleteButton } from "@/components/DeleteButton";
import { Card, NoDb, yesNo } from "@/components/ui";
import { Field } from "@/components/Field";
import { pct } from "@/lib/game";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card px-5 py-4 flex-1 min-w-[150px]">
      <div className="text-[12px] text-text-label">{label}</div>
      <div className="num text-[24px] font-medium mt-1">{value}</div>
      {sub && <div className="text-[12px] text-text-secondary">{sub}</div>}
    </div>
  );
}

export default async function TeamPage({ params }: PageProps<"/t/[team]">) {
  await connection(); // DB rows change at runtime: never prerender a build-time snapshot
  if (!hasDb()) return <NoDb />;
  const n = Number((await params).team);
  if (!Number.isInteger(n)) notFound();
  const rows = await getTeam(n);
  const admin = await isLead();
  const k = rows.length;
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const avg = (f: (r: (typeof rows)[number]) => number) => (k ? (sum(f) / k).toFixed(1) : "[—]");
  const launched = sum((r) => r.launched_pollen + r.launched_nectar);
  const scored = sum((r) => r.scored_pollen + r.scored_nectar);
  const known = (f: (r: (typeof rows)[number]) => boolean | null) => rows.filter((r) => f(r) != null);
  const rate = (f: (r: (typeof rows)[number]) => boolean | null) => {
    const kn = known(f);
    return kn.length ? pct(kn.filter((r) => f(r)).length, kn.length) : "[—]";
  };

  return (
    <>
      <header className="mb-6">
        <Link href="/teams" className="text-link text-[12px]">← Teams</Link>
        <h1 className="num text-[28px] font-medium">{n}</h1>
        <p className="text-text-secondary">{k} matches with vision data</p>
        {admin && k > 0 && <div className="-ml-2 mt-1"><DeleteButton api={`/api/vision/team/${n}`} label="Clear all vision data"
          confirm={`Removes ${n}'s stats from all ${k} matches. Match Review stays.`} /></div>}
      </header>
      {k === 0 ? (
        <div className="card p-5 text-text-body">No processed matches for this team yet.</div>
      ) : (
        <>
          <div className="flex flex-wrap gap-4 mb-5">
            <Stat label="Launched / match" value={avg((r) => r.launched_pollen + r.launched_nectar)}
              sub={`pollen ${avg((r) => r.launched_pollen)} · nectar ${avg((r) => r.launched_nectar)}`} />
            <Stat label="Scored / match" value={avg((r) => r.scored_pollen + r.scored_nectar)}
              sub={`pollen ${avg((r) => r.scored_pollen)} · nectar ${avg((r) => r.scored_nectar)}`} />
            <Stat label="Accuracy" value={pct(scored, launched)} sub={`${scored} of ${launched} balls`} />
            <Stat label="Auto launched / scored" value={`${avg((r) => r.auto_launched)} / ${avg((r) => r.auto_scored)}`} />
            <Stat label="Leave · park" value={`${rate((r) => r.leave)} · ${rate((r) => r.teleop_park)}`}
              sub={`auto park ${rate((r) => r.auto_park)}`} />
          </div>
          <div className="flex flex-wrap gap-5">
            <Card title="Auto paths (blue matches rotated onto red)" className="flex-[1_1_320px] max-w-[380px]">
              <Field size={340} paths={rows.map((r, i) => ({
                pts: r.auto_path.map((p) => [p[1], p[2]] as [number, number]),
                opacity: i === rows.length - 1 ? 1 : 0.45,
              }))} />
              <p className="text-[12px] text-text-label mt-2">Latest match solid; earlier matches faded.</p>
            </Card>
            <div className="card overflow-x-auto flex-[999_1_560px] min-w-0">
              <table className="data">
                <thead>
                  <tr><th>Match</th><th>Launched P / N</th><th>Scored P / N</th><th>Accuracy</th><th>Leave</th><th>Park</th><th>Alliance tips A / T</th><th>Tracked</th>{admin && <th />}</tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={`${r.event}/${r.match}`}>
                      <td><Link className="num text-link" href={`/m/${encodeURIComponent(r.event)}/${encodeURIComponent(r.match)}`}>
                        <span className="sq" style={{ background: `var(--color-${r.alliance})` }} />{r.match}</Link></td>
                      <td className="num">{r.launched_pollen} / {r.launched_nectar}</td>
                      <td className="num">{r.scored_pollen} / {r.scored_nectar}</td>
                      <td className="num">{pct(r.scored_pollen + r.scored_nectar, r.launched_pollen + r.launched_nectar)}</td>
                      <td>{yesNo(r.leave)}</td>
                      <td>{yesNo(r.teleop_park)}</td>
                      <td className="num">{r.tips_alliance_auto} / {r.tips_alliance_teleop}</td>
                      <td className="num">{r.tracked_pct == null ? "[—]" : pct(r.tracked_pct, 1)}</td>
                      {admin && <td><DeleteButton small label="×" confirm={`Drop ${r.match}?`}
                        api={`/api/vision/team/${n}?event=${encodeURIComponent(r.event)}&match=${encodeURIComponent(r.match)}`} /></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  );
}
