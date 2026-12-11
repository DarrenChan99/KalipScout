// Before an event plays any matches: who's going and how strong they've been this season.
import { useEffect, useState } from 'react';
import { fmt, phi, sosWord, type Model } from '../lib/model';
import { activeTeams, cachedStats, loadStats, strengthLine, type TeamStat } from '../lib/events';
import { Empty, TeamNum } from '../components/ui';
import { EpaNum, Stat } from '../components/charts';
import { sosClass } from './Rankings';

/** Season strength (real or projected) for the teams at an event. */
export function useSeasonStrength(season: number, nums: number[] | null) {
  const [st, setSt] = useState<{ stats: Map<number, TeamStat | null>; active: number } | null>(null);
  const [err, setErr] = useState(false);
  const key = nums?.join(',') ?? '';
  useEffect(() => {
    if (!key) return;
    let live = true;
    activeTeams(season)
      .then((active) => {
        if (!live) return;
        setSt({ stats: cachedStats(season, active), active });
        return loadStats(season, key.split(',').map(Number), active, (m) => live && setSt({ stats: m, active }));
      })
      .catch(() => live && setErr(true));
    return () => { live = false; };
  }, [key, season]);
  return { ...st, err };
}

export type Strength = ReturnType<typeof useSeasonStrength>;

const days = (d: string) => Math.round((new Date(`${d}T12:00:00`).getTime() - Date.now()) / 864e5);

export function PreviewStats({ model, s }: { model: Model; s: Strength }) {
  const rated = model.rows.flatMap((t) => { const x = s.stats?.get(t.num); return x ? [{ t, x }] : []; }).sort((a, b) => b.x.opr - a.x.opr);
  const top = rated[0];
  const elite = rated.filter((r) => r.x.pct >= 0.95).length, strong = rated.filter((r) => r.x.pct >= 0.75 && r.x.pct < 0.95).length;
  const avg3 = rated.slice(0, 3).reduce((a, r) => a + r.x.opr, 0) / Math.max(1, Math.min(3, rated.length));
  const base = `/events/${model.ev.season}/${encodeURIComponent(model.ev.code)}`;
  const d = days(model.ev.start);
  return (
    <div className="stats">
      <Stat label="Strongest team" value={top ? <a href={`${base}/team/${top.t.num}`}>{top.t.num}</a> : '–'}
        sub={top ? (top.x.proj ? `Projected ${top.x.opr.toFixed(1)} from past seasons` : `Season OPR ${top.x.opr.toFixed(1)} · #${top.x.rank} worldwide`) : s.stats ? 'Not enough results yet this season' : 'Loading…'} />
      <Stat label="Top 5% · top 25%" value={s.stats ? `${elite} · ${strong}` : '–'} sub={rated.some((r) => r.x.proj) ? `incl. ${rated.filter((r) => r.x.proj && r.x.pct >= 0.75).length} projected` : 'teams worldwide, by season results'} tip="How many teams here are in the top 5% worldwide by season OPR, and how many more in the top 25%. Teams with no results yet are projected from past seasons." />
      <Stat label="Top 3 average" value={rated.length ? avg3.toFixed(1) : '–'} sub="season OPR or projection, how deep the top is" />
      <Stat label={d > 0 ? 'Starts in' : 'Starts'} value={d > 1 ? `${d} days` : d === 1 ? 'Tomorrow' : d === 0 ? 'Today' : model.ev.start} sub={`${model.rows.length} teams registered`} />
    </div>
  );
}

/** Strength of schedule before any match is played, from season OPRs: how often an average team would lose in each team's slots. */
function seasonSchedule(model: Model, stats: Map<number, TeamStat | null> | undefined) {
  const out = new Map<number, { sos: number; n: number; ew: number }>();
  const quals = model.matches.filter((m) => m.quals && m.red.length && m.blue.length);
  if (!stats || !quals.length) return out;
  const rated = model.rows.map((t) => stats.get(t.num)?.opr).filter((v): v is number => v != null);
  if (!rated.length) return out;
  const avg = rated.reduce((a, b) => a + b, 0) / rated.length;
  const opr = (n: number) => stats.get(n)?.opr ?? avg; // no results yet: treat as average
  const sg = Math.max(10, 0.35 * 2 * avg) * Math.SQRT2; // typical alliance miss, about a third of an alliance score
  for (const t of model.rows) {
    let ew = 0, n = 0;
    for (const m of quals) {
      const side = m.red.includes(t.num) ? m.red : m.blue.includes(t.num) ? m.blue : null;
      if (!side) continue;
      const opp = side === m.red ? m.blue : m.red;
      const mine = side.filter((x) => x !== t.num).reduce((a, x) => a + opr(x), 0) + avg;
      ew += phi((mine - opp.reduce((a, x) => a + opr(x), 0)) / sg);
      n++;
    }
    if (n) out.set(t.num, { sos: 1 - ew / n, n, ew });
  }
  return out;
}

export function Preview({ model, s }: { model: Model; s: Strength }) {
  const sched = seasonSchedule(model, s.stats);
  const rows = [...model.rows].sort((a, b) => (s.stats?.get(b.num)?.opr ?? -1) - (s.stats?.get(a.num)?.opr ?? -1) || a.num - b.num);
  if (!rows.length) return <section className="card"><Empty>No teams registered yet.</Empty></section>;
  return (
    <section className="card flush">
      <div className="card-head pad"><h2>Teams going</h2><span className="label">Sorted by season strength. Starting EPAs use these numbers.</span></div>
      {s.err && <p className="small bad pad">Couldn't load every team's season results from FIRST.</p>}
      <div className="scroll">
        <table className="data rk">
          <thead><tr><th className="w-num">#</th><th className="l">Team</th><th className="r" data-tip="This season's OPR, or a projection from past seasons (marked proj.)">Season OPR</th><th className="l">Based on</th>{sched.size > 0 && <th className="l" data-tip="Strength of schedule from season results: 50 is average, higher is harder">Schedule</th>}</tr></thead>
          <tbody>
            {rows.map((t, i) => {
              const x = s.stats?.get(t.num);
              return (
                <tr key={t.num}>
                  <td className="num label">{x ? i + 1 : '–'}</td>
                  <td className="l"><span className="teamcell"><TeamNum model={model} num={t.num} /><span className="tname">{t.name}</span></span></td>
                  <td className="r num epa" data-tip={x ? strengthLine(x) : undefined}>{x ? <>{x.proj && <span className="label projtag">proj. </span>}<EpaNum value={x.opr.toFixed(1)} pct={100 * x.pct} of="worldwide this season" /></> : s.stats?.has(t.num) ? <span className="label">–</span> : <span className="label">…</span>}</td>
                  <td className="l small muted basis">{x ? (x.proj ?? `This season: #${x.rank} worldwide`) : ''}</td>
                  {sched.size > 0 && <td className="l">{(() => {
                    const k = sched.get(t.num);
                    return k ? <span className={`pill outline ${sosClass(k.sos)}`} data-tip={`An average team in these ${k.n} slots would expect ${fmt(k.ew)} wins, using season strength`}>{sosWord(k.sos)} <span className="num">{Math.round(k.sos * 100)}</span></span> : '–';
                  })()}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="label pad foot">Season OPR is each team's best single-event OPR this season, computed from FIRST's official results. Teams with no results yet are projected: their world-rank percentile from the last two seasons (last season counts 70%), pulled toward average since teams change between seasons, then read off this season's real OPR spread. OPR colours compare with all {s.active?.toLocaleString() ?? '…'} active teams worldwide: red at the bottom, then amber, green, blue, and purple for the very top.{sched.size > 0 ? ' Schedule uses these numbers for partners and opponents.' : ' Schedule strength appears once the match schedule is posted.'}</p>
    </section>
  );
}
