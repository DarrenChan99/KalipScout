import { Fragment, useMemo, useState } from 'react';
import { fmt, sosWord, type Model, type TeamRow } from '../lib/model';
import type { Outlook } from '../lib/sim';
import type { ScoutSummary } from '../lib/store';
import { rankLabels } from '../lib/api';
import { Empty, Spark, TeamNum } from '../components/ui';
import { Delta, ProbBar, StackBar, StackLegend, EpaNum, Swing } from '../components/charts';
import { Select } from '../components/Select';
import { useTeam } from '@/lib/team-client';
import { CommentsButton, TeamComments } from './Comments';

type Key = 'place' | 'num' | 'epa' | 'swing' | 'auto' | 'tele' | 'eg' | 'opr' | 'rec' | 'sos' | 'other' | 'now' | 'rs' | 'tb' | 'pred' | 'top4';
export type Source = 'match' | 'scout';
/** Schedule pill class: difficulty is the one place green/orange mean something (spec FR-4). */
export const sosClass = (s: number) => `sos sos-${sosWord(s).toLowerCase()}`;

/** Last 5 played quals: bar height = alliance score, lavender = win, gray = loss. */
function FormBars({ games, max }: { games: { score: number; won: boolean | null }[]; max: number }) {
  if (!games.length) return <span className="label">–</span>;
  return (
    <span className="formbars" role="img" aria-label={`Last ${games.length}: ${games.map((g) => (g.won ? 'win' : g.won === false ? 'loss' : 'tie')).join(', ')}`}>
      {games.map((g, i) => <i key={i} className={g.won ? 'w' : 'l'} style={{ height: Math.max(4, (g.score / max) * 22) }} />)}
    </span>
  );
}

// Columns where a smaller number is better sort ascending first.
const ASC: Key[] = ['place', 'num', 'now', 'pred', 'swing'];

/** EPA parts from the chosen source. Scouting EPA is null for robots nobody scouted. */
export function epaOf(t: TeamRow, src: Source, s?: ScoutSummary) {
  return src === 'match' ? t.epa : s?.sepa ?? null;
}

function value(t: TeamRow, k: Key, src: Source, s: ScoutSummary | undefined, o: Outlook | undefined): number {
  const e = epaOf(t, src, s);
  switch (k) {
    case 'place': case 'epa': return k === 'place' ? -(e?.tot ?? -1) : e?.tot ?? -1;
    case 'num': return t.num;
    case 'swing': return t.swing ?? 9999; // steadiest first; teams with too few matches last
    case 'auto': return e?.auto ?? -1;
    case 'tele': return e?.tele ?? -1;
    case 'eg': return e?.eg ?? -1;
    case 'opr': return t.opr ?? -1;
    case 'rec': return t.w + t.t / 2;
    case 'sos': return t.sos ?? -1;
    case 'other': return (src === 'match' ? s?.sepa?.tot : t.epa.tot) ?? -1;
    case 'now': return t.rank ?? o?.now ?? 9999;
    case 'rs': return t.rs ?? -1;
    case 'tb': return t.tb ?? -1;
    case 'pred': return o?.pred ?? 9999;
    case 'top4': return o?.pTop4 ?? -1;
  }
}

export function Rankings({ model, scout, look }: { model: Model; scout: Map<number, ScoutSummary>; look: Map<number, Outlook> }) {
  const [sort, setSort] = useState<{ k: Key; asc: boolean }>({ k: 'epa', asc: false });
  const [open, setOpen] = useState<Set<number>>(new Set()); // teams with their comments showing
  const flip = (n: number) => setOpen((o) => { const x = new Set(o); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  const [src, setSrc] = useState<Source>(() => (localStorage.getItem('ftcscout:src') === 'scout' ? 'scout' : 'match'));
  const pickSrc = (v: Source) => { setSrc(v); try { localStorage.setItem('ftcscout:src', v); } catch { /* ignore */ } };
  const [details, setDetails] = useState(() => localStorage.getItem('ftcscout:rkview') === 'details');
  const pickView = (d: boolean) => { setDetails(d); try { localStorage.setItem('ftcscout:rkview', d ? 'details' : 'summary'); } catch { /* ignore */ } };
  const rows = useMemo(() => {
    const r = [...model.rows].sort((a, b) =>
      value(a, sort.k, src, scout.get(a.num), look.get(a.num)) - value(b, sort.k, src, scout.get(b.num), look.get(b.num)) || b.epaRank - a.epaRank);
    return sort.asc ? r : r.reverse();
  }, [model, sort, scout, src, look]);
  const place = useMemo(() => {
    const r = model.rows.map((t) => [t.num, epaOf(t, src, scout.get(t.num))?.tot ?? -Infinity] as const).sort((a, b) => b[1] - a[1]);
    return new Map(r.map(([n, v], i) => [n, v === -Infinity ? null : i + 1]));
  }, [model, scout, src]);
  const [me] = useTeam();
  const mine = me?.team?.ftcNumber ?? null;
  const form = useMemo(() => {
    const f = new Map<number, { score: number; won: boolean | null }[]>();
    for (const m of model.matches) {
      if (!m.quals || !m.played) continue;
      for (const [side, mineS, theirS] of [[m.red, m.scoreRed!, m.scoreBlue!], [m.blue, m.scoreBlue!, m.scoreRed!]] as const)
        for (const n of side) f.set(n, [...(f.get(n) ?? []), { score: mineS, won: mineS === theirS ? null : mineS > theirS }]);
    }
    return f;
  }, [model]);
  const formMax = Math.max(1, ...[...form.values()].flat().map((g) => g.score));
  const scouted = model.rows.filter((t) => scout.get(t.num)?.sepa).length;
  const parts = (t: TeamRow) => epaOf(t, src, scout.get(t.num));
  const maxEpa = Math.max(1, ...model.rows.map((t) => { const e = parts(t); return e ? Math.max(e.auto, 0) + Math.max(e.tele, 0) + Math.max(e.eg, 0) : 0; }));
  const quals = model.matches.filter((m) => m.quals);
  const left = quals.filter((m) => !m.played).length;
  const click = (k: Key) => setSort((s) => (s.k === k ? { k, asc: !s.asc } : { k, asc: ASC.includes(k) }));
  const H = (k: Key, label: string, className = '', tip?: string) => (
    <th key={k} className={className} data-tip={tip} aria-sort={sort.k === k ? (sort.asc ? 'ascending' : 'descending') : undefined}>
      <button onClick={() => click(k)}>{label}{sort.k === k ? (sort.asc ? ' ▴' : ' ▾') : ''}</button>
    </th>
  );
  const other = src === 'match' ? 'Scout EPA' : 'Match EPA';
  const official = model.rows.some((t) => t.rs != null); // FIRST has posted rankings
  const L = rankLabels(model.ev.season);
  const rs = (t: TeamRow) => (t.rs == null ? '–' : t.rs.toFixed(model.ev.season >= 2025 ? 2 : 0));
  const tb = (t: TeamRow) => (t.tb == null ? '–' : t.tb.toFixed(model.ev.season >= 2025 ? 1 : 0));
  const swings = model.rows.map((t) => t.swing);

  return (
    <section className="card flush">
      <div className="card-head pad">
        <h2>Teams by EPA</h2>
        <div className="headright">
          {!details && <StackLegend />}
          <div className="seg hide-sm" role="tablist" aria-label="Columns">
            <button role="tab" aria-selected={!details} onClick={() => pickView(false)} data-tip="EPA bars, form, schedule and outlook">Summary</button>
            <button role="tab" aria-selected={details} onClick={() => pickView(true)} data-tip="Auto, teleop and endgame numbers, OPR and EPA trend">Details</button>
          </div>
          <div className="seg neutral" role="tablist" aria-label="EPA source">
            <button role="tab" aria-selected={src === 'match'} onClick={() => pickSrc('match')} data-tip="From official match scores (FIRST)">From matches</button>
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
                  {H('place', "#", 'w-num')}
                  {H('num', "Team", 'l')}
                  {H('epa', "EPA", 'r')}
                  {H('swing', "Swing", 'l', "How erratic a team's scores are: ± points match to match. Steady, Mixed or Erratic compared with the other teams here.")}
                  {details
                    ? <>{H('auto', 'Auto', 'r')}{H('tele', 'Teleop', 'r')}{H('eg', 'Endgame', 'r')}{H('opr', 'OPR', 'r', 'Offensive power rating: least squares over qualification scores, no penalties')}</>
                    : <th className="l barcol">Auto · Tele · End</th>}
                  {H('rec', "Form", 'l', "Alliance scores in played quals, and win-loss record")}
                  {H('sos', "Schedule", 'l', "Strength of schedule: 50 is average, higher is harder")}
                  {H('other', other, 'r', src === 'match' ? 'EPA from your scouting, for comparison' : 'EPA from match scores, for comparison')}
                  {H('now', official ? 'Rank' : 'Now', 'r', official ? "FIRST's official rank: ranking score first, then tiebreakers" : 'Rank now from played quals (wins, then points). FIRST hasn\'t posted its rankings yet.')}
                  {official && <>{H('rs', L.rs, 'r', L.rsTip)}{H('tb', L.tb, 'r', L.tbTip)}</>}
                  {details && <th className="l">Trend</th>}
                  {left > 0 && <>
                    {H('pred', 'Predicted', 'r', `Average final rank over 2,000 simulations of the ${left} remaining quals`)}
                    {H('top4', "P(top 4)", 'l', "Chance to finish in the top 4 after the remaining quals")}
                  </>}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => {
                  const s = scout.get(t.num), e = parts(t), o = look.get(t.num);
                  return (<Fragment key={t.num}>
                    <tr className={t.num === mine ? 'mine' : undefined}>
                      <td className="num label">{place.get(t.num) ?? '–'}</td>
                      <td className="l">
                        <span className="teamcell">
                          <TeamNum model={model} num={t.num} />
                          <span className="tname">{t.name}</span>
                          <CommentsButton s={s} open={open.has(t.num)} onClick={() => flip(t.num)} />
                        </span>
                      </td>
                      <td className="r num epa"><EpaNum value={fmt(e?.tot)} pct={o?.pct} /></td>
                      <td className="l"><Swing swing={t.swing} all={swings} n={t.contrib.length} /></td>
                      {details ? <>
                        <td className="r num">{fmt(e?.auto)}</td>
                        <td className="r num">{fmt(e?.tele)}</td>
                        <td className="r num">{fmt(e?.eg)}</td>
                        <td className="r num muted">{fmt(t.opr)}</td>
                      </> : <td className="l barcol">{e ? <span data-tip={`Auto ${fmt(e.auto)} · Teleop ${fmt(e.tele)} · Endgame ${fmt(e.eg)}`}><StackBar auto={e.auto} tele={e.tele} eg={e.eg} max={maxEpa} /></span> : <span className="label">not scouted</span>}</td>}
                      <td className="l"><span className="formcol"><FormBars games={(form.get(t.num) ?? []).slice(-5)} max={formMax} /><span className="num label">{t.w}–{t.l}{t.t ? `–${t.t}` : ''}</span></span></td>
                      <td className="l">{t.sos == null ? '–' : (
                        <span className={`pill outline ${sosClass(t.sos)}`} data-tip={`An average team in these slots would expect ${fmt(t.sosEW)} wins of ${t.sosN}`}>
                          {sosWord(t.sos)} <span className="num">{Math.round(t.sos * 100)}</span>
                        </span>
                      )}</td>
                      <td className="r num muted">{src === 'match'
                        ? (s?.sepa ? <span data-tip={`${s.n} scouted match${s.n > 1 ? 'es' : ''}`}>{fmt(s.sepa.tot)}</span> : '–')
                        : fmt(t.epa.tot)}</td>
                      <td className="r num">{t.rank ?? o?.now ?? '–'}</td>
                      {official && <><td className="r num">{rs(t)}</td><td className="r num muted">{tb(t)}</td></>}
                      {details && <td className="l spk" data-tip="EPA after each match"><Spark h={t.hist} /></td>}
                      {left > 0 && <>
                        <td className="r">{o ? <span className="predcell"><span className="num">{o.pred.toFixed(1)}</span><Delta from={o.now} to={o.pred} /></span> : '–'}</td>
                        <td className="l">{o ? <ProbBar p={o.pTop4} /> : '–'}</td>
                      </>}
                    </tr>
                    {open.has(t.num) && <tr className="cmtrow"><td /><td className="l" colSpan={99}><TeamComments s={s} /></td></tr>}
                  </Fragment>);
                })}
              </tbody>
            </table>
          </div>

          <div className="phonesort pad">
            <label className="inline">Sort by
              <Select value={`${sort.k}:${sort.asc ? 'a' : 'd'}`} onChange={(ev) => { const [k, d] = ev.target.value.split(':'); setSort({ k: k as Key, asc: d === 'a' }); }}>
                <option value="epa:d">EPA</option>
                <option value="auto:d">Auto</option>
                <option value="tele:d">Teleop</option>
                <option value="eg:d">Endgame</option>
                <option value="opr:d">OPR</option>
                <option value="sos:d">Hardest schedule</option>
                <option value="sos:a">Easiest schedule</option>
                <option value="rec:d">Record</option>
                <option value="now:a">Official rank</option>
                {official && <option value="rs:d">{L.rs} (ranking score)</option>}
                {left > 0 && <option value="top4:d">Chance of top 4</option>}
                <option value="other:d">{other}</option>
                <option value="num:a">Team number</option>
              </Select>
            </label>
          </div>
          <ul className="phonelist">
            {rows.map((t) => {
              const e = parts(t), o = look.get(t.num), s = scout.get(t.num);
              return (
                <li key={t.num} className={t.num === mine ? 'mine' : undefined}>
                  <a className="rowlink" href={`/events/${model.ev.season}/${model.ev.code}/team/${t.num}`}>
                    <span className="num label pos">{place.get(t.num) ?? '–'}</span>
                    <span className="who">
                      <span className="whotop"><b className="num">{t.num}</b></span>
                      <span className="tname">{t.name}</span>
                    </span>
                    <span className="bignum"><b className="num"><EpaNum value={fmt(e?.tot)} pct={o?.pct} /></b><span className="label">EPA</span></span>
                  </a>
                  {e && <div className="indent"><StackBar auto={e.auto} tele={e.tele} eg={e.eg} max={maxEpa} height={6} /></div>}
                  {o && (
                    <div className="indent phonemeta label">
                      <span>Rank <b className="num">{t.rank ?? o.now ?? '–'}</b>{t.rs != null ? <> · {L.rs} <b className="num">{rs(t)}</b> · {L.tb} <b className="num">{tb(t)}</b></> : null}{left ? <> → <b className="num">{o.pred.toFixed(1)}</b> <Delta from={o.now} to={o.pred} /></> : null}</span>
                      {left ? <span className="probline">Top 4 <ProbBar p={o.pTop4} width={44} /></span> : null}
                    </div>
                  )}
                  <div className="indent phonemeta label">
                    <span>{e ? <>A <b className="num">{fmt(e.auto)}</b> · T <b className="num">{fmt(e.tele)}</b> · E <b className="num">{fmt(e.eg)}</b></> : 'Not scouted'}</span>
                    <span className="num">{t.w}–{t.l}{t.t ? `–${t.t}` : ''}</span>
                    {t.swing != null && <span>Swing <Swing swing={t.swing} all={swings} n={t.contrib.length} /></span>}
                    {t.sos != null && <span className={`pill outline ${sosClass(t.sos)}`}>{sosWord(t.sos)} <span className="num">{Math.round(t.sos * 100)}</span></span>}
                    <CommentsButton s={s} open={open.has(t.num)} onClick={() => flip(t.num)} />
                  </div>
                  {open.has(t.num) && <div className="indent pkcmts"><TeamComments s={s} /></div>}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="label pad foot">
        {left ? `Predicted rank and P(top 4) come from 2,000 simulations of the ${left} remaining quals (wins, then points). ` : ''}
        For current events, each team starts from its season OPR, or a projection from past seasons if it has no results yet, so early matches move it less. EPA colours go from red (bottom of this event) through amber and green to blue and purple (the top). Hover a team number for its name; click a column to sort.
      </p>
    </section>
  );
}
