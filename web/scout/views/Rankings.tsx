import { useMemo, useState } from 'react';
import { fmt, sosWord, type Model, type TeamRow } from '../lib/model';
import type { Outlook } from '../lib/sim';
import type { ScoutSummary } from '../lib/store';
import { Empty, TeamNum } from '../components/ui';
import { Delta, MiniCols, ProbBar, StackBar, StackLegend, TierPill } from '../components/charts';

type Key = 'place' | 'num' | 'epa' | 'rec' | 'sos' | 'other' | 'now' | 'pred' | 'top4';
export type Source = 'match' | 'scout';
// Columns where a smaller number is better sort ascending first.
const ASC: Key[] = ['place', 'num', 'now', 'pred'];

/** EPA parts from the chosen source. Scouting EPA is null for robots nobody scouted. */
export function epaOf(t: TeamRow, src: Source, s?: ScoutSummary) {
  return src === 'match' ? t.epa : s?.sepa ?? null;
}

function value(t: TeamRow, k: Key, src: Source, s: ScoutSummary | undefined, o: Outlook | undefined): number {
  const e = epaOf(t, src, s);
  switch (k) {
    case 'place': case 'epa': return k === 'place' ? -(e?.tot ?? -1) : e?.tot ?? -1;
    case 'num': return t.num;
    case 'rec': return t.w + t.t / 2;
    case 'sos': return t.sos ?? -1;
    case 'other': return (src === 'match' ? s?.sepa?.tot : t.epa.tot) ?? -1;
    case 'now': return o?.now ?? 9999;
    case 'pred': return o?.pred ?? 9999;
    case 'top4': return o?.pTop4 ?? -1;
  }
}

export function Rankings({ model, scout, look }: { model: Model; scout: Map<number, ScoutSummary>; look: Map<number, Outlook> }) {
  const [sort, setSort] = useState<{ k: Key; asc: boolean }>({ k: 'epa', asc: false });
  const [src, setSrc] = useState<Source>(() => (localStorage.getItem('ftcscout:src') === 'scout' ? 'scout' : 'match'));
  const pickSrc = (v: Source) => { setSrc(v); try { localStorage.setItem('ftcscout:src', v); } catch { /* ignore */ } };
  const rows = useMemo(() => {
    const r = [...model.rows].sort((a, b) =>
      value(a, sort.k, src, scout.get(a.num), look.get(a.num)) - value(b, sort.k, src, scout.get(b.num), look.get(b.num)) || b.epaRank - a.epaRank);
    return sort.asc ? r : r.reverse();
  }, [model, sort, scout, src, look]);
  const place = useMemo(() => {
    const r = model.rows.map((t) => [t.num, epaOf(t, src, scout.get(t.num))?.tot ?? -Infinity] as const).sort((a, b) => b[1] - a[1]);
    return new Map(r.map(([n, v], i) => [n, v === -Infinity ? null : i + 1]));
  }, [model, scout, src]);
  const scouted = model.rows.filter((t) => scout.get(t.num)?.sepa).length;
  const parts = (t: TeamRow) => epaOf(t, src, scout.get(t.num));
  const maxEpa = Math.max(1, ...model.rows.map((t) => { const e = parts(t); return e ? Math.max(e.auto, 0) + Math.max(e.tele, 0) + Math.max(e.eg, 0) : 0; }));
  const maxScore = Math.max(1, ...[...look.values()].flatMap((o) => o.scores));
  const quals = model.matches.filter((m) => m.quals);
  const left = quals.filter((m) => !m.played).length;
  const click = (k: Key) => setSort((s) => (s.k === k ? { k, asc: !s.asc } : { k, asc: ASC.includes(k) }));
  const H = ({ k, children, tip, className = '' }: { k: Key; children: React.ReactNode; tip?: string; className?: string }) => (
    <th className={className} data-tip={tip} aria-sort={sort.k === k ? (sort.asc ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => click(k)}>{children}{sort.k === k ? (sort.asc ? ' ▴' : ' ▾') : ''}</button>
    </th>
  );
  const other = src === 'match' ? 'Scout EPA' : 'Match EPA';

  return (
    <section className="card flush">
      <div className="card-head pad">
        <h2>Teams by EPA</h2>
        <div className="headright">
          <StackLegend />
          <div className="seg" role="tablist" aria-label="EPA source">
            <button role="tab" aria-selected={src === 'match'} onClick={() => pickSrc('match')} data-tip="From official match scores (FTCScout)">From matches</button>
            <button role="tab" aria-selected={src === 'scout'} onClick={() => pickSrc('scout')} data-tip="From your scouts' entries, robot by robot">From scouting</button>
          </div>
        </div>
      </div>
      {src === 'scout' && <p className="label pad">Scouting EPA uses each robot's own scouted points, so it can tell partners apart. {scouted} of {model.rows.length} teams scouted; the rest show –.</p>}
      {!rows.length ? <Empty>This event has no teams listed yet.</Empty> : (
        <>
          <div className="scroll desk">
            <table className="data rk">
              <thead>
                <tr>
                  <H k="place" className="w-num">#</H>
                  <H k="num" className="l">Team</H>
                  <H k="epa" className="r">EPA</H>
                  <th className="l barcol">Auto · Teleop · Endgame</th>
                  <H k="rec" className="l" tip="Alliance scores in played quals, and win-loss record">Form</H>
                  <H k="sos" className="l" tip="Strength of schedule: 50 is average, higher is harder">Schedule</H>
                  <H k="other" className="r" tip={src === 'match' ? 'EPA from your scouting, for comparison' : 'EPA from match scores, for comparison'}>{other}</H>
                  <H k="now" className="r" tip="Official rank now">Now</H>
                  {left > 0 && <>
                    <H k="pred" className="r" tip={`Average final rank over 2,000 simulations of the ${left} remaining quals`}>Predicted</H>
                    <H k="top4" className="l" tip="Chance to finish in the top 4 after the remaining quals">P(top 4)</H>
                  </>}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => {
                  const s = scout.get(t.num), e = parts(t), o = look.get(t.num);
                  return (
                    <tr key={t.num}>
                      <td className="num label">{place.get(t.num) ?? '–'}</td>
                      <td className="l">
                        <span className="teamcell">
                          <TeamNum model={model} num={t.num} />
                          <span className="tname">{t.name}</span>
                          {o && <TierPill tier={o.tier} />}
                        </span>
                      </td>
                      <td className="r num epa">{fmt(e?.tot)}</td>
                      <td className="l barcol">{e ? <span data-tip={`Auto ${fmt(e.auto)} · Teleop ${fmt(e.tele)} · Endgame ${fmt(e.eg)}`}><StackBar auto={e.auto} tele={e.tele} eg={e.eg} max={maxEpa} /></span> : <span className="label">not scouted</span>}</td>
                      <td className="l"><span className="formcol"><MiniCols values={o?.scores ?? []} max={maxScore} /><span className="num label">{t.w}–{t.l}{t.t ? `–${t.t}` : ''}</span></span></td>
                      <td className="l">{t.sos == null ? '–' : (
                        <span className="pill outline" data-tip={`An average team in these slots would expect ${fmt(t.sosEW)} wins of ${t.sosN}`}>
                          {sosWord(t.sos)} <span className="num">{Math.round(t.sos * 100)}</span>
                        </span>
                      )}</td>
                      <td className="r num muted">{src === 'match'
                        ? (s?.sepa ? <span data-tip={`${s.n} scouted match${s.n > 1 ? 'es' : ''}`}>{fmt(s.sepa.tot)}</span> : '–')
                        : fmt(t.epa.tot)}</td>
                      <td className="r num muted">{o?.now ?? '–'}</td>
                      {left > 0 && <>
                        <td className="r">{o ? <span className="predcell"><span className="num">{o.pred.toFixed(1)}</span><Delta from={o.now} to={o.pred} /></span> : '–'}</td>
                        <td className="l">{o ? <ProbBar p={o.pTop4} /> : '–'}</td>
                      </>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="phonelist">
            {rows.map((t) => {
              const e = parts(t), o = look.get(t.num);
              return (
                <li key={t.num}>
                  <a className="rowlink" href={`/events/${model.ev.season}/${model.ev.code}/team/${t.num}`}>
                    <span className="num label pos">{place.get(t.num) ?? '–'}</span>
                    <span className="who">
                      <span className="whotop"><b className="num">{t.num}</b>{o && <TierPill tier={o.tier} />}</span>
                      <span className="tname">{t.name}</span>
                    </span>
                    <span className="bignum"><b className="num">{fmt(e?.tot)}</b><span className="label">EPA</span></span>
                  </a>
                  {e && <div className="indent"><StackBar auto={e.auto} tele={e.tele} eg={e.eg} max={maxEpa} height={6} /></div>}
                  {o && (
                    <div className="indent phonemeta label">
                      <span>Rank <b className="num">{o.now ?? '–'}</b>{left ? <> → <b className="num">{o.pred.toFixed(1)}</b> <Delta from={o.now} to={o.pred} /></> : null}</span>
                      {left ? <span className="probline">Top 4 <ProbBar p={o.pTop4} width={44} /></span> : <span className="num">{t.w}–{t.l}{t.t ? `–${t.t}` : ''}</span>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="label pad foot">
        {left ? `Predicted rank and P(top 4) come from 2,000 simulations of the ${left} remaining quals (wins, then points). ` : ''}
        Tiers are by EPA at this event. Hover a team number for its name; click a column to sort.
      </p>
    </section>
  );
}
