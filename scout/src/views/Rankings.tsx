import { useMemo, useState } from 'react';
import { fmt, sosWord, type Model, type TeamRow } from '../lib/model';
import type { ScoutSummary } from '../lib/store';
import { Card, Empty, Spark, TeamNum } from '../components/ui';

type Key = 'epaRank' | 'num' | 'epa' | 'auto' | 'tele' | 'eg' | 'opr' | 'rec' | 'sos' | 'scout' | 'rank';
const COLS: [Key, string, string?][] = [
  ['epaRank', '#'], ['num', 'Team'], ['epa', 'EPA'], ['auto', 'Auto'], ['tele', 'Teleop'], ['eg', 'Endgame'],
  ['opr', 'OPR'], ['rec', 'Record'], ['sos', 'Schedule', 'Strength of schedule: 50 is average, higher is harder'],
  ['scout', 'Other EPA'], ['rank', 'Official'],
];
export type Source = 'match' | 'scout';
// Columns where a smaller number is better sort ascending first.
const ASC: Key[] = ['epaRank', 'num', 'rank'];

/** EPA parts from the chosen source. Scouting EPA is null for robots nobody scouted. */
export function epaOf(t: TeamRow, src: Source, s?: ScoutSummary) {
  return src === 'match' ? t.epa : s?.sepa ?? null;
}

function value(t: TeamRow, k: Key, src: Source, s?: ScoutSummary): number {
  const e = epaOf(t, src, s);
  switch (k) {
    case 'epaRank': return -(e?.tot ?? -1);
    case 'epa': return e?.tot ?? -1;
    case 'auto': return e?.auto ?? -1;
    case 'tele': return e?.tele ?? -1;
    case 'eg': return e?.eg ?? -1;
    case 'rec': return t.w + t.t / 2;
    case 'sos': return t.sos ?? -1;
    case 'scout': return (src === 'match' ? s?.sepa?.tot : t.epa.tot) ?? -1;
    case 'rank': return t.rank ?? 9999;
    case 'opr': return t.opr ?? -1;
    default: return t[k];
  }
}

export function Rankings({ model, scout }: { model: Model; scout: Map<number, ScoutSummary> }) {
  const [sort, setSort] = useState<{ k: Key; asc: boolean }>({ k: 'epa', asc: false });
  const [src, setSrc] = useState<Source>(() => (localStorage.getItem('ftcscout:src') === 'scout' ? 'scout' : 'match'));
  const pickSrc = (v: Source) => { setSrc(v); try { localStorage.setItem('ftcscout:src', v); } catch { /* ignore */ } };
  const rows = useMemo(() => {
    const r = [...model.rows].sort((a, b) => value(a, sort.k, src, scout.get(a.num)) - value(b, sort.k, src, scout.get(b.num)) || b.epaRank - a.epaRank);
    return sort.asc ? r : r.reverse();
  }, [model, sort, scout, src]);
  // Rank by the chosen source
  const place = useMemo(() => {
    const r = [...model.rows].sort((a, b) => a.epaRank - b.epaRank).map((t) => [t.num, epaOf(t, src, scout.get(t.num))?.tot ?? -Infinity] as const).sort((a, b) => b[1] - a[1]);
    return new Map(r.map(([n, v], i) => [n, v === -Infinity ? null : i + 1]));
  }, [model, scout, src]);
  const scouted = model.rows.filter((t) => scout.get(t.num)?.sepa).length;
  const max = Math.max(1, ...model.rows.map((r) => epaOf(r, src, scout.get(r.num))?.tot ?? 0));
  const click = (k: Key) => setSort((s) => (s.k === k ? { k, asc: !s.asc } : { k, asc: ASC.includes(k) }));

  return (
    <Card>
      <div className="card-head">
        <h2>EPA rankings</h2>
        <div className="seg" role="tablist" aria-label="EPA source">
          <button role="tab" aria-selected={src === 'match'} onClick={() => pickSrc('match')} data-tip="From official match scores (FTCScout)">From matches</button>
          <button role="tab" aria-selected={src === 'scout'} onClick={() => pickSrc('scout')} data-tip="From your scouts' entries, robot by robot">From scouting</button>
        </div>
      </div>
      <p className="muted small">
        {src === 'match'
          ? 'Match EPA splits each official alliance score between its 2 robots. Click a column to sort; hover a team number for its name.'
          : `Scouting EPA uses each robot's own scouted points, so it can tell partners apart. ${scouted} of ${model.rows.length} teams scouted; the rest show –.`}
      </p>
      {!rows.length ? <Empty>This event has no teams listed yet.</Empty> : (
        <div className="scroll">
          <table className="rk">
            <thead>
              <tr>
                {COLS.map(([k, l, tip]) => (
                  <th key={k} className={k === 'num' ? 'l' : ''} data-tip={k === 'scout' ? (src === 'match' ? 'EPA from scouting, for comparison' : 'EPA from match scores, for comparison') : tip} aria-sort={sort.k === k ? (sort.asc ? 'ascending' : 'descending') : undefined}>
                    <button onClick={() => click(k)}>{k === 'scout' ? (src === 'match' ? 'Scout EPA' : 'Match EPA') : l}{sort.k === k ? (sort.asc ? ' ▴' : ' ▾') : ''}</button>
                  </th>
                ))}
                <th>Trend</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const s = scout.get(t.num);
                const e = epaOf(t, src, s);
                return (
                  <tr key={t.num}>
                    <td className="muted">{place.get(t.num) ?? '–'}</td>
                    <td className="l team"><TeamNum model={model} num={t.num} /><span className="tname">{t.name}</span></td>
                    <td>
                      <span className="epa">
                        <b>{fmt(e?.tot)}</b>
                        <span className="track"><i className={src} style={{ width: `${e ? Math.max(2, (e.tot / max) * 100) : 0}%` }} /></span>
                      </span>
                    </td>
                    <td>{fmt(e?.auto)}</td>
                    <td>{fmt(e?.tele)}</td>
                    <td>{fmt(e?.eg)}</td>
                    <td>{fmt(t.opr)}</td>
                    <td>{t.w}-{t.l}{t.t ? `-${t.t}` : ''}</td>
                    <td>{t.sos == null ? '–' : (
                      <span className={`pill ${sosWord(t.sos).toLowerCase()}`} data-tip={`An average team in these slots would expect ${fmt(t.sosEW)} wins of ${t.sosN}`}>
                        {sosWord(t.sos)} {Math.round(t.sos * 100)}
                      </span>
                    )}</td>
                    <td className="muted">{src === 'match'
                      ? (s?.sepa ? <span data-tip={`${s.n} scouted match${s.n > 1 ? 'es' : ''}`}>{fmt(s.sepa.tot)}</span> : '–')
                      : fmt(t.epa.tot)}</td>
                    <td className="muted">{t.rank ?? '–'}</td>
                    <td className="spk"><Spark h={t.hist} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
