'use client';
// World leaderboard on the Teams tab: every FTC team in the world, ranked by season OPR (best event, without
// penalties), for any season from 2019 on. Loads 200 event records at a time from FTCScout and keeps each
// team's best; "Show more" (or scrolling to the end) loads the next batch. Search filters what's loaded.
import { useEffect, useMemo, useRef, useState } from 'react';
import { SEASONS } from '../lib/api';
import { activeTeams, leaderboardChunk, type LeaderRow } from '../lib/ftcscout';
import { EpaNum } from '../components/charts';
import { Select } from '../components/Select';

const ALL = [
  ...SEASONS.map((s) => ({ year: s.year, label: s.label })),
  { year: 2021, label: '2021–22 FREIGHT FRENZY' },
  { year: 2020, label: '2020–21 ULTIMATE GOAL' },
  { year: 2019, label: '2019–20 SKYSTONE' },
].filter((s, i, a) => a.findIndex((x) => x.year === s.year) === i).sort((a, b) => b.year - a.year);

const f1 = (n: number) => n.toFixed(1);
const KALIPSO = 23346;

type State = { rows: LeaderRow[]; next: number; done: boolean; loading: boolean; error: boolean };
const EMPTY: State = { rows: [], next: 0, done: false, loading: true, error: false };

export function Leaderboard() {
  const [season, setSeason] = useState<number>(() => {
    const q = typeof location === 'undefined' ? NaN : Number(new URLSearchParams(location.search).get('season'));
    return ALL.some((s) => s.year === q) ? q : ALL[0].year;
  });
  const [st, setSt] = useState<State>(EMPTY);
  const [of, setOf] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const gen = useRef(0);
  const seen = useRef(new Set<number>());

  const load = (s: number, skip: number, fresh: boolean) => {
    const g = fresh ? ++gen.current : gen.current;
    if (fresh) { seen.current = new Set(); setSt(EMPTY); } else setSt((x) => ({ ...x, loading: true, error: false }));
    leaderboardChunk(s, skip).then((c) => {
      if (g !== gen.current) return; // season changed meanwhile
      const add = c.rows.filter((r) => !seen.current.has(r.number) && seen.current.add(r.number));
      setSt((x) => ({ rows: [...(fresh ? [] : x.rows), ...add], next: c.next, done: c.done, loading: false, error: false }));
    }, () => g === gen.current && setSt((x) => ({ ...x, loading: false, error: true })));
  };

  useEffect(() => {
    load(season, 0, true);
    setOf(null);
    activeTeams(season).then(setOf);
    const u = new URL(location.href);
    if (season === ALL[0].year) u.searchParams.delete('season'); else u.searchParams.set('season', String(season));
    history.replaceState(history.state, '', u);
  }, [season]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load the next batch when the end of the list scrolls into view.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = end.current;
    if (!el || st.loading || st.done || st.error || q) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && load(season, st.next, false), { rootMargin: '400px' });
    io.observe(el);
    return () => io.disconnect();
  }, [st, season, q]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const ranked = st.rows.map((r, i) => ({ r, rank: i + 1 }));
    return s ? ranked.filter(({ r }) => String(r.number).startsWith(s) || r.name.toLowerCase().includes(s) || r.where.toLowerCase().includes(s)) : ranked;
  }, [st.rows, q]);

  return (
    <section className="card flush lb">
      <div className="card-head pad lb-head">
        <div>
          <h2>World leaderboard</h2>
          <p className="muted small">Every team ranked by season OPR (best event, without penalties){of ? ` · ${of.toLocaleString()} teams competed` : ''}</p>
        </div>
        <div className="lb-ctrl">
          <input className="lb-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a team or place" aria-label="Filter the leaderboard" />
          <Select value={season} onChange={(e) => { setQ(''); setSeason(Number(e.target.value)); }} aria-label="Season">
            {ALL.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
          </Select>
        </div>
      </div>
      {st.error && !st.rows.length ? <p className="pad muted">Couldn&apos;t load the leaderboard from FTCScout. <button className="linkbtn" onClick={() => load(season, 0, true)}>Try again</button></p>
        : !st.loading && !st.rows.length ? <p className="pad muted">No results for this season yet.</p> : (
        <div className="scroll">
          <table className="data lb-table">
            <thead><tr>
              <th>#</th><th className="l">Team</th><th className="l">From</th>
              <th data-tip="Points the team adds per match at its best event, without penalties">OPR</th>
              <th>Auto</th><th data-tip="TeleOp including endgame">TeleOp</th>
              <th className="l">Best event</th><th data-tip="Qualification record at that event">Record</th>
            </tr></thead>
            <tbody>
              {shown.map(({ r, rank }) => (
                <tr key={r.number} className={r.number === KALIPSO ? 'lb-us' : ''}>
                  <td className="num lb-rank">{rank}</td>
                  <td className="l"><a href={`/teams/${r.number}?season=${season}`}><b className="num">{r.number}</b> <span className="lb-name">{r.name}</span></a></td>
                  <td className="l muted small lb-where">{r.where}</td>
                  <td className="num"><EpaNum value={f1(r.opr)} pct={of ? 100 * (1 - (rank - 1) / of) : null} of="worldwide this season" /></td>
                  <td className="num muted">{f1(r.auto)}</td>
                  <td className="num muted">{f1(r.opr - r.auto)}</td>
                  <td className="l small lb-ev"><a href={`/events/${season}/${encodeURIComponent(r.event)}`} title={r.eventName}>{r.eventName}</a></td>
                  <td className="num muted">{r.w}-{r.l}-{r.t}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div ref={end} className="pad lb-foot">
        {st.loading ? <span className="muted small">Loading{st.rows.length ? ' more' : ''} teams…</span>
          : q && shown.length === 0 ? <span className="muted small">No loaded team matches “{q}”.{!st.done && ' '}{!st.done && <button className="linkbtn" onClick={() => load(season, st.next, false)}>Load more teams</button>}</span>
          : st.error ? <button className="linkbtn" onClick={() => load(season, st.next, false)}>Couldn&apos;t load more. Try again</button>
          : !st.done ? <button className="linkbtn" onClick={() => load(season, st.next, false)}>Show more</button>
          : st.rows.length ? <span className="muted small">All {st.rows.length.toLocaleString()} teams</span> : null}
      </div>
    </section>
  );
}
