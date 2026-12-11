'use client';
// A team's whole FTC history, like a Blue Alliance team page: who they are, a tab per season they played (with
// their world rank that year), and for the picked season their OPR, record and awards, then every event with
// its rank, record and each match they played (alliances, scores, win or loss). Data: FTCScout, public.
import { useEffect, useMemo, useState } from 'react';
import { SEASONS } from '../lib/api';
import { teamInfo, teamHistorySeason, type HistEvent, type HistMatch, type HistSeason, type TeamInfo } from '../lib/ftcscout';
import { Icon } from '@/components/Icon';
import { AwardLine } from './Awards';
import { awardLook } from '../lib/awards';
import { EpaNum, epaColor, Stat } from '../components/charts';
import { eventPredictionsCached, type EventPred, type MatchPred } from '../lib/teamPred';

const LATEST = SEASONS[0].year;
const GAME: Record<number, string> = {
  ...Object.fromEntries(SEASONS.map((s) => [s.year, s.label.replace(/^\S+\s/, '')])),
  2021: 'FREIGHT FRENZY', 2020: 'ULTIMATE GOAL', 2019: 'SKYSTONE',
};
const yrs = (s: number) => `${s}–${String(s + 1).slice(2)}`;
const f1 = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(1));
const pctOf = (rank: number | null, of: number | null) => (rank && of ? 100 * (1 - (rank - 1) / of) : null);
const day = (d: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
const span = (a: string, b: string) => (!a ? '' : !b || a === b ? day(a) : `${day(a)} – ${day(b)}`);

export function TeamHistory({ number }: { number: number }) {
  const [info, setInfo] = useState<TeamInfo | null | undefined>(undefined);
  const [season, setSeason] = useState<number | null>(null);
  const [data, setData] = useState<Record<number, HistSeason | 'err'>>({});
  const [err, setErr] = useState(false);

  useEffect(() => {
    let live = true;
    setInfo(undefined); setErr(false);
    teamInfo(number, LATEST).then((t) => {
      if (!live) return;
      setInfo(t);
      const want = Number(new URLSearchParams(location.search).get('season'));
      setSeason(t?.seasons.some((s) => s.season === want) ? want : t?.seasons[0]?.season ?? null);
    }, () => live && setErr(true));
    return () => { live = false; };
  }, [number]);

  useEffect(() => {
    if (season == null || data[season]) return;
    let live = true;
    teamHistorySeason(number, season).then((h) => live && setData((d) => ({ ...d, [season]: h })), () => live && setData((d) => ({ ...d, [season]: 'err' })));
    return () => { live = false; };
  }, [number, season, data]);

  const pick = (s: number) => {
    setSeason(s);
    const u = new URL(location.href); u.searchParams.set('season', String(s)); history.replaceState(history.state, '', u);
  };

  if (err) return <div className="card"><h2>Couldn't reach FTCScout</h2><p className="muted">Team history comes from FTCScout. <button className="linkbtn" onClick={() => location.reload()}>Try again</button></p></div>;
  if (info === undefined) return <header className="th-head"><div className="label">Team</div><h1 className="display num">{number}</h1><p className="muted">Loading history…</p></header>;
  if (info === null) return <div className="card"><h2>No team {number}</h2><p className="muted">FTCScout has no team with that number. <a href="/">Search again</a></p></div>;

  const where = [info.location?.city, info.location?.state, info.location?.country && info.location.country !== 'USA' ? info.location.country : null].filter(Boolean).join(', ');
  const h = season != null ? data[season] : undefined;
  const sum = info.seasons.find((s) => s.season === season);

  return (
    <>
      <header className="th-head">
        <div className="label">FTC team{info.rookieYear ? ` · rookie year ${yrs(info.rookieYear)}` : ''}</div>
        <h1 className="display"><span className="num">{info.number}</span> {info.name}</h1>
        <p className="muted">
          {[where, info.school].filter(Boolean).join(' · ')}
          {info.website && <> · <a href={/^https?:/.test(info.website) ? info.website : `https://${info.website}`} target="_blank" rel="noreferrer noopener">{info.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></>}
        </p>
      </header>

      {info.seasons.length === 0 ? (
        <div className="card"><p className="muted">No events on record yet.</p></div>
      ) : (
        <nav className="th-years" aria-label="Seasons">
          {info.seasons.map((s) => {
            const p = pctOf(s.rank, s.of);
            return (
              <button key={s.season} className="th-year pressable" aria-pressed={s.season === season} onClick={() => pick(s.season)}>
                <b className="num">{yrs(s.season)}</b>
                <span className="th-game">{GAME[s.season] ?? ''}</span>
                {s.rank ? <span className="th-rank num" style={{ color: p != null ? epaColor(p) : undefined }}>#{s.rank.toLocaleString()}</span> : <span className="th-rank muted">{s.events} event{s.events === 1 ? '' : 's'}</span>}
              </button>
            );
          })}
        </nav>
      )}

      {season != null && (h === undefined ? <p className="muted">Loading {yrs(season)}…</p>
        : h === 'err' ? <div className="card"><p className="muted">Couldn't load {yrs(season)} from FTCScout. <button className="linkbtn" onClick={() => setData((d) => { const x = { ...d }; delete x[season]; return x; })}>Try again</button></p></div>
        : <SeasonView h={h} n={info.number} of={sum?.of ?? null} />)}
    </>
  );
}

function SeasonView({ h, n, of }: { h: HistSeason; n: number; of: number | null }) {
  const rec = useMemo(() => {
    let w = 0, l = 0, t = 0;
    for (const e of h.events) for (const m of e.matches) { if (m.result === 'W') w++; else if (m.result === 'L') l++; else if (m.result === 'T') t++; }
    return { w, l, t, n: w + l + t };
  }, [h]);
  // Predictions: the event pages' EPA model run over each event, every match predicted from the ones before it.
  const [preds, setPreds] = useState<Record<string, EventPred | null>>({});
  useEffect(() => {
    let live = true;
    setPreds({});
    for (const e of h.events)
      eventPredictionsCached(h.season, e.code, n).then((p) => live && setPreds((x) => ({ ...x, [e.code]: p })));
    return () => { live = false; };
  }, [h, n]);
  const season = useMemo(() => {
    let exp = 0, won = 0, g = 0, upcoming = 0, upExp = 0, epa: number | null = null;
    for (const e of h.events) {
      const p = preds[e.code];
      if (!p) continue;
      exp += p.expWins; won += p.wins; g += p.graded;
      if (p.epa != null) epa = p.epa; // events are in date order: the latest event's EPA
      for (const m of e.matches) if (!m.played) { const q = p.byMatch.get(m.key); if (q) { upcoming++; upExp += q.pWin; } }
    }
    return { exp, won, g, upcoming, upExp, epa, loading: h.events.some((e) => !(e.code in preds)) };
  }, [h, preds]);
  const p = pctOf(h.rank, of);
  return (
    <>
      <div className="stats th-stats">
        <Stat label="Season OPR" value={h.opr == null ? '—' : <EpaNum value={f1(h.opr)} pct={p} of="worldwide that season" />} sub="best event, without penalties" />
        <Stat label="World rank" value={h.rank ? `#${h.rank.toLocaleString()}` : '—'} sub={of ? `of ${of.toLocaleString()} teams` : undefined} />
        <Stat label="Auto · TeleOp" value={h.auto == null || h.opr == null ? '—' : <>{Math.round(h.auto)} <span className="muted">·</span> {Math.round(h.opr - h.auto)}</>} sub={h.auto == null || h.opr == null ? undefined : `points per match · teleop includes endgame`} />
        <Stat label="Predicted win rate" value={season.g ? `${Math.round((100 * season.exp) / season.g)}%` : season.upcoming ? `${Math.round((100 * season.upExp) / season.upcoming)}%` : season.loading ? '…' : '—'}
          sub={season.g ? `${season.exp.toFixed(1)} wins expected · ${season.won % 1 ? season.won.toFixed(1) : season.won} won${season.won - season.exp >= 1 ? ' · beat the odds' : ''}` : season.upcoming ? `in ${season.upcoming} upcoming matches` : season.loading ? 'running the model' : undefined} />
        <Stat label="EPA" value={season.epa == null ? (season.loading ? '…' : '—') : f1(season.epa)} sub="points they add per match · latest event" />
        <Stat label="Record" value={rec.n ? `${rec.w}-${rec.l}-${rec.t}` : '—'} sub={rec.n ? `${Math.round((100 * rec.w) / rec.n)}% won · ${rec.n} matches` : 'no matches played'} />
      </div>

      {h.awards.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>Awards</h2><span className="muted small">{h.awards.length}</span></div>
          <p className="legend label awlegend">{[['honor', 'Top honor'], ['robot', 'Engineering'], ['people', 'Team and people'], ['silver', 'Other']].map(([t, l]) => <span key={t} className={`tone-${t}`}><i className="sq" />{l}</span>)}</p>
          <ul className="th-awards">{h.awards.map((a, i) => {
            const { icon, color } = awardLook(a.type);
            return <li key={i} style={{ ['--tone' as string]: color }}><span className="icontile"><Icon k={icon} size={22} /></span><span><b>{a.name}</b><span className="muted small">{a.event}</span></span></li>;
          })}</ul>
        </section>
      )}

      {h.events.length === 0 ? <div className="card"><p className="muted">No events that season.</p></div>
        : [...h.events].reverse().map((e) => <EventBlock key={e.code} e={e} n={n} season={h.season} pred={preds[e.code]} />)}
    </>
  );
}

function EventBlock({ e, n, season, pred }: { e: HistEvent; n: number; season: number; pred: EventPred | null | undefined }) {
  const played = e.matches.some((m) => m.played);
  return (
    <section className="card flush th-event">
      <div className="card-head pad">
        <div className="th-evtitle">
          <h2><a href={`/events/${season}/${encodeURIComponent(e.code)}/team/${n}`}>{e.name}</a></h2>
          <p className="muted small">{[span(e.start, e.end), e.where, e.code].filter(Boolean).join(' · ')}</p>
          <AwardLine season={season} code={e.code} team={n} />
        </div>
        <div className="th-evstats">
          {e.rank != null && <span><span className="label">Rank</span> <b className="num">{e.rank}</b></span>}
          {(e.wins || e.losses || e.ties) ? <span><span className="label">Quals</span> <b className="num">{e.wins}-{e.losses}-{e.ties}</b></span> : null}
          {pred?.epa != null && <span data-tip={`Expected points added per match, end of event · #${pred.epaRank} of ${pred.teams} here`}><span className="label">EPA</span> <b className="num">{f1(pred.epa)}</b></span>}
          {pred && pred.graded > 0 && <span data-tip={`Model expected ${pred.expWins.toFixed(1)} wins in ${pred.graded} matches; called ${pred.accuracy == null ? '—' : Math.round(100 * pred.accuracy) + '%'} of this event's matches right`}><span className="label">Exp. wins</span> <b className="num">{pred.expWins.toFixed(1)}</b></span>}
          {e.opr && <span data-tip={`Auto ${f1(e.opr.auto)} · TeleOp with endgame ${f1(e.opr.tot - e.opr.auto)}`}><span className="label">OPR</span> <b className="num">{f1(e.opr.tot)}</b></span>}
        </div>
      </div>
      {e.awards.length > 0 && <p className="pad th-evawards">{e.awards.map((a, i) => <span key={i} className="pill tone-x" style={{ ['--tone' as string]: awardLook(a.type).color }}><Icon k={awardLook(a.type).icon} size={16} />{a.name}</span>)}</p>}
      {e.matches.length === 0 ? <p className="pad muted small th-none">{played ? '' : 'No match results yet.'}</p> : (
        <div className="scroll">
          <table className="data th-matches">
            <thead><tr><th className="l">Match</th><th className="l">Red</th><th className="l">Blue</th><th>Score</th><th data-tip="Predicted score, red – blue, from each team's EPA going into the match">Predicted</th><th data-tip="Chance they win, before the match">Win %</th><th>Result</th></tr></thead>
            <tbody>{e.matches.map((m) => <MatchRow key={m.key} m={m} n={n} p={pred === undefined ? undefined : pred?.byMatch.get(m.key) ?? null} />)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Teams({ list, n, side, won }: { list: number[]; n: number; side: 'red' | 'blue'; won: boolean }) {
  return (
    <td className={`l th-teams ${side} ${won ? 'won' : ''}`}>
      {list.map((t) => t === n ? <b key={t} className="num th-us">{t}</b> : <a key={t} className="num" href={`/teams/${t}`}>{t}</a>)}
    </td>
  );
}

function MatchRow({ m, n, p }: { m: HistMatch; n: number; p: MatchPred | null | undefined }) {
  const upset = p && m.played && !p.noShow && ((m.result === 'W' && p.pWin < 0.35) || (m.result === 'L' && p.pWin > 0.65));
  const redWon = m.played && (m.redScore ?? 0) > (m.blueScore ?? 0), blueWon = m.played && (m.blueScore ?? 0) > (m.redScore ?? 0);
  return (
    <tr className={m.level === 'Quals' ? '' : 'th-playoff'}>
      <td className="l"><b className="num">{m.label}</b>{m.surrogate && <span className="muted small" data-tip="Surrogate match: doesn't count toward their record"> S</span>}</td>
      <Teams list={m.red} n={n} side="red" won={redWon} />
      <Teams list={m.blue} n={n} side="blue" won={blueWon} />
      <td className="num th-score">
        {m.played ? <><span className={`red ${redWon ? 'won' : ''} ${m.us === 'red' ? 'us' : ''}`}>{m.redScore}</span><span className="muted">–</span><span className={`blue ${blueWon ? 'won' : ''} ${m.us === 'blue' ? 'us' : ''}`}>{m.blueScore}</span></> : <span className="muted">—</span>}
      </td>
      <td className="num th-pred">{p?.noShow ? <span className="muted small" data-tip="Marked a no-show: the alliance played without them, so it's predicted without them">no-show</span> : p ? <><span className="red">{Math.round(m.us === 'blue' ? p.them : p.us)}</span><span className="muted">–</span><span className="blue">{Math.round(m.us === 'blue' ? p.us : p.them)}</span></> : <span className="muted">{p === undefined ? '…' : '—'}</span>}</td>
      <td className="num th-win">{p ? <span className="th-pwin" style={{ ['--p' as string]: `${Math.round(100 * p.pWin)}%` }}>{Math.round(100 * p.pWin)}%</span> : <span className="muted">{p === undefined ? '…' : '—'}</span>}</td>
      <td>{upset && <span className="th-upset" data-tip={m.result === 'W' ? 'Won as the underdog' : 'Lost as the favorite'}>{m.result === 'W' ? '▲' : '▼'}</span>}{m.result && <span className={`th-res ${m.result}`}>{m.result === 'W' ? 'Win' : m.result === 'L' ? 'Loss' : 'Tie'}</span>}</td>
    </tr>
  );
}
