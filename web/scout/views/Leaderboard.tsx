'use client';
// Leaderboard tab: NorCal or the whole world, ranked by EPA or another metric, any season from 2019 on.
// The server works out every team's season at once (lib/seasonEpa.ts), so switching board or metric is instant.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTeam } from '@/lib/team-client';
import { SEASONS } from '../lib/api';
import type { SeasonBoard, SeasonRow } from '../lib/seasonEpa';
import { Select } from '../components/Select';

const ALL = [
  ...SEASONS.map((s) => ({ year: s.year, label: s.label })),
  { year: 2021, label: '2021–22 FREIGHT FRENZY' },
  { year: 2020, label: '2020–21 ULTIMATE GOAL' },
  { year: 2019, label: '2019–20 SKYSTONE' },
].filter((s, i, a) => a.findIndex((x) => x.year === s.year) === i).sort((a, b) => b.year - a.year);

const f1 = (n: number) => n.toFixed(1);
const winRate = (r: SeasonRow) => (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t);
const METRICS = [
  { k: 'epa', label: 'EPA', tip: 'Expected points added per match, carried through every official event this season', get: (r: SeasonRow) => r.epa },
  { k: 'auto', label: 'Auto', tip: 'The autonomous part of EPA', get: (r: SeasonRow) => r.auto },
  { k: 'tele', label: 'TeleOp', tip: 'The TeleOp part of EPA, including endgame', get: (r: SeasonRow) => r.tele },
  { k: 'opr', label: 'OPR', tip: 'Points added per qualification match at its best event', get: (r: SeasonRow) => r.opr ?? -Infinity },
  { k: 'avg', label: 'Avg', tip: "Its alliances' average score, without penalties", get: (r: SeasonRow) => r.avg },
  { k: 'high', label: 'High', tip: "Its alliances' highest score, without penalties", get: (r: SeasonRow) => r.high },
  { k: 'win', label: 'Record', tip: 'Qualification wins, losses and ties, ranked by win rate', get: winRate },
] as const;
type Metric = (typeof METRICS)[number]['k'];
type Board = 'norcal' | 'world';
// Rank order by the chosen metric, or by team number; clicking the lit header again flips it.
type Order = { k: 'rank' | 'team'; flip: boolean };
const BEST: Order = { k: 'rank', flip: false };
const PICK: Record<Metric, string> = { epa: 'EPA', auto: 'Auto EPA', tele: 'TeleOp EPA', opr: 'OPR', avg: 'Average score', high: 'High score', win: 'Win rate' };
const PAGE = 100;

export function Leaderboard() {
  const [init] = useState(() => new URLSearchParams(location.search)); // client-only view (Root loads it with ssr: false)
  const [season, setSeason] = useState(() => ALL.find((s) => s.year === Number(init.get('season')))?.year ?? ALL[0].year);
  const [board, setBoard] = useState<Board>(init.get('board') === 'world' ? 'world' : 'norcal');
  const [by, setBy] = useState<Metric>(METRICS.find((m) => m.k === init.get('by'))?.k ?? 'epa');
  const [order, setOrder] = useState<Order>(BEST);
  const [q, setQ] = useState('');
  const [show, setShow] = useState(PAGE);
  const [data, setData] = useState<SeasonBoard | null>(null);
  const [error, setError] = useState(false);
  const [tries, setTries] = useState(0);
  const [team] = useTeam();
  const mine = team?.team?.ftcNumber ?? 23346;

  useEffect(() => {
    let on = true;
    setData(null); setError(false);
    fetch(`/api/leaderboard?season=${season}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: SeasonBoard) => on && setData(d), () => on && setError(true));
    return () => { on = false; };
  }, [season, tries]);

  // Keep the choice in the address, so a board can be shared and Back returns to it.
  useEffect(() => {
    const u = new URL(location.href);
    for (const [k, v, d] of [['season', String(season), String(ALL[0].year)], ['board', board, 'norcal'], ['by', by, 'epa']])
      if (v === d) u.searchParams.delete(k); else u.searchParams.set(k, v);
    history.replaceState(history.state, '', u);
  }, [season, board, by]);
  useEffect(() => setShow(PAGE), [season, board, by, q, order]);

  const rankBy = (k: Metric) => { setOrder(k === by && order.k === 'rank' ? { k: 'rank', flip: !order.flip } : BEST); setBy(k); };
  const orderBy = (k: Order['k']) => setOrder((o) => ({ k, flip: o.k === k && !o.flip }));

  const ranked = useMemo(() => {
    const get = METRICS.find((m) => m.k === by)!.get;
    const world = [...(data?.rows ?? [])].sort((a, b) => get(b) - get(a) || b.epa - a.epa).map((r, i) => ({ r, world: i + 1 }));
    return (board === 'world' ? world : world.filter((x) => x.r.region === 'USCANO')).map((x, i) => ({ ...x, rank: i + 1 }));
  }, [data, by, board]);
  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    const hits = s ? ranked.filter(({ r }) => String(r.num).startsWith(s) || r.name.toLowerCase().includes(s) || r.where.toLowerCase().includes(s)) : [...ranked];
    if (order.k === 'team') hits.sort((a, b) => a.r.num - b.r.num);
    return order.flip ? hits.reverse() : hits;
  }, [ranked, q, order]);

  const end = useRef<HTMLDivElement>(null);
  const more = found.length > show;
  useEffect(() => {
    if (!end.current || !more) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setShow((n) => n + PAGE), { rootMargin: '400px' });
    io.observe(end.current);
    return () => io.disconnect();
  }, [more, show]);

  const arrow = (down: boolean) => (down ? ' ▾' : ' ▴');
  const cell = (k: Metric, r: SeasonRow) =>
    k === 'epa' ? <span className="epahl">{f1(r.epa)}</span>
    : k === 'win' ? `${r.w}-${r.l}-${r.t}`
    : k === 'opr' ? (r.opr == null ? '–' : <a className="lb-opr" href={`/events/${season}/${encodeURIComponent(r.best)}`} title={`At ${r.best}`}>{f1(r.opr)}</a>)
    : k === 'high' ? r.high : f1(r[k]);

  return (
    <>
      <h1 className="lb-title">Leaderboard</h1>
      <section className="card flush lb">
        <div className="card-head pad lb-head">
          <div className="seg" role="group" aria-label="Leaderboard">
            <button aria-pressed={board === 'norcal'} onClick={() => setBoard('norcal')}>NorCal</button>
            <button aria-pressed={board === 'world'} onClick={() => setBoard('world')}>World</button>
          </div>
          <div className="lb-ctrl">
            <Select value={by} onChange={(e) => { setBy(e.target.value as Metric); setOrder(BEST); }} aria-label="Rank by">
              {METRICS.map((m) => <option key={m.k} value={m.k}>Rank by {PICK[m.k]}</option>)}
            </Select>
            <Select value={season} onChange={(e) => setSeason(Number(e.target.value))} aria-label="Season">
              {ALL.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
            </Select>
            <input className="lb-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a team or place" aria-label="Filter the leaderboard" />
          </div>
        </div>
        {error ? <p className="pad muted">Couldn&apos;t load this season from FTCScout. <button className="linkbtn" onClick={() => setTries((n) => n + 1)}>Try again</button></p>
          : !data ? <p className="pad muted" role="status">Working out EPA from every match of the season. The first time can take half a minute.</p>
          : !found.length ? <p className="pad muted">{q ? `No team matches “${q}”.` : 'No results for this season yet.'}</p> : (
          <div className="scroll">
            <table className="data lb-table">
              <thead><tr>
                <th data-tip="Rank order; click again to flip"><button onClick={() => orderBy('rank')}>#</button></th>
                <th className="l" data-tip="Order by team number" aria-sort={order.k === 'team' ? (order.flip ? 'descending' : 'ascending') : undefined}>
                  <button onClick={() => orderBy('team')}>Team{order.k === 'team' ? arrow(order.flip) : ''}</button>
                </th>
                {METRICS.map((m) => (
                  <th key={m.k} className={`r ${by === m.k ? 'on' : ''}`} data-tip={m.tip} aria-sort={by === m.k && order.k === 'rank' ? (order.flip ? 'ascending' : 'descending') : undefined}>
                    <button onClick={() => rankBy(m.k)}>{m.label}{by === m.k && order.k === 'rank' ? arrow(!order.flip) : ''}</button>
                  </th>
                ))}
                {board === 'norcal' && <th className="r" data-tip="World rank by the same metric; click to flip the order"><button onClick={() => orderBy('rank')}>World</button></th>}
              </tr></thead>
              <tbody>
                {found.slice(0, show).map(({ r, rank, world }) => (
                  <tr key={r.num} className={r.num === mine ? 'lb-us' : ''}>
                    <td className="num lb-rank">{rank}</td>
                    <td className="l">
                      <a href={`/teams/${r.num}?season=${season}`}><b className="num">{r.num}</b> <span className="lb-name">{r.name}</span></a>
                      <div className="muted small lb-where">{r.where}</div>
                    </td>
                    {METRICS.map((m) => <td key={m.k} className={`num r ${by === m.k ? 'on' : 'muted'}`}>{cell(m.k, r)}</td>)}
                    {board === 'norcal' && <td className="num r muted">#{world}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && found.length > 0 && (
          <div ref={end} className="pad lb-foot">
            {more ? <button className="linkbtn" onClick={() => setShow((n) => n + PAGE)}>Show more</button>
              : <span className="muted small">{found.length.toLocaleString()} team{found.length === 1 ? '' : 's'}</span>}
          </div>
        )}
      </section>
    </>
  );
}
