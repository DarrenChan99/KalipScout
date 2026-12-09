import { useCallback, useEffect, useMemo, useState } from 'react';
import { cachedEvent, fetchEvent, searchEvents, SEASONS, type EventHit, type RawEvent } from './lib/api';
import { computeModel, fmt, type MatchRow, type Model } from './lib/model';
import { SAMPLE_CODE, sampleEvent } from './lib/sample';
import { summarize, useScout, type ScoutSummary } from './lib/store';
import { Card, Empty, Tooltip, go } from './components/ui';
import { Logo } from './components/Logo';
import { SyncBadge } from './views/Team';
import { MatchTable, hasSurprise } from './views/MatchTable';
import { PlayContext, VideoPlayer, VideoSetup } from './views/Video';
import { Rankings } from './views/Rankings';
import { TeamPage } from './views/TeamPage';
import { Scout } from './views/Scout';
import { Picklist } from './views/Picklist';
import { DataCheck } from './views/DataCheck';

type Route = { season: number; code: string; tab: string; team?: number } | null;

function parse(hash: string): Route {
  const p = hash.replace(/^#\/?/, '').split('/');
  if (p[0] !== 'e' || !p[1] || !p[2]) return null;
  return { season: +p[1], code: decodeURIComponent(p[2]).toUpperCase(), tab: p[3] || 'rankings', team: p[3] === 'team' ? +p[4] : undefined };
}

const TABS = [['rankings', 'Rankings'], ['matches', 'Matches'], ['scout', 'Scout'], ['picklist', 'Picklist'], ['data', 'Data check']];

export default function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  useEffect(() => {
    const f = () => { setRoute(parse(location.hash)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);

  return (
    <div className="sky">
      <Tooltip />
      <header className="bar">
        <a className="brand" href="#/"><Logo size={26} /> KalipScout</a>
        <span className="muted small">FTC ratings and scouting · data from FTCScout</span>
        <span className="grow-space" />
        <SyncBadge />
      </header>
      <main>{route ? <EventView key={`${route.season}/${route.code}`} route={route} /> : <Home />}</main>
    </div>
  );
}


function Home() {
  const [season, setSeason] = useState(() => Number(localStorage.getItem('ftcscout:season') ?? 2026));
  const [code, setCode] = useState('');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<EventHit[] | null>(null);
  const [status, setStatus] = useState('');
  const recent: { season: number; code: string; name: string }[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('ftcscout:recent') || '[]'); } catch { return []; }
  }, []);
  const open = (s: number, c: string) => { localStorage.setItem('ftcscout:season', String(s)); go(`#/e/${s}/${encodeURIComponent(c.trim().toUpperCase())}`); };

  return (
    <div className="home">
      <Card className="hero">
        <h1>Rank any FTC event by EPA, then scout it.</h1>
        <p className="muted">Pull matches from FTCScout, rate every team by expected points added, see who had an easy schedule, and collect your own match and pit scouting.</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (code.trim()) open(season, code); }}>
          <label>Season
            <select value={season} onChange={(e) => setSeason(+e.target.value)}>
              {SEASONS.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
            </select>
          </label>
          <label>Event code<input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. USCAFFFAQ" autoCapitalize="characters" spellCheck={false} /></label>
          <button className="primary" type="submit">Open event</button>
        </form>
        <form className="row" onSubmit={async (e) => {
          e.preventDefault();
          if (!q.trim()) return;
          setHits(null);
          try { const h = await searchEvents(season, q.trim(), (s) => setStatus(`Searching… ${s}s`)); setHits(h); setStatus(h.length ? '' : 'No events matched. Try fewer words.'); }
          catch (err) { setStatus((err as Error).message); }
        }}>
          <label className="grow">Or search by name<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. San Diego league" /></label>
          <button className="ghost" type="submit">Search</button>
        </form>
        {status && <p className="muted">{status}</p>}
        {hits && hits.length > 0 && (
          <ul className="hits">{hits.map((h) => (
            <li key={h.code}><button onClick={() => open(season, h.code)}><b>{h.name}</b><span>{h.code} · {h.start} · {h.type}</span></button></li>
          ))}</ul>
        )}
        <p className="small">FTCScout down or no event handy? <a href={`#/e/2026/${SAMPLE_CODE}`}>Open a sample event with made-up data</a>.</p>
      </Card>
      {recent.length > 0 && (
        <Card>
          <h2>Recent events</h2>
          <ul className="hits">{recent.map((r) => (
            <li key={r.season + r.code}><button onClick={() => open(r.season, r.code)}><b>{r.name}</b><span>{r.code} · {r.season}</span></button></li>
          ))}</ul>
        </Card>
      )}
    </div>
  );
}

function EventView({ route }: { route: NonNullable<Route> }) {
  const { season, code } = route;
  const isSample = code === SAMPLE_CODE;
  const [ev, setEv] = useState<RawEvent | null>(() => (isSample ? sampleEvent() : cachedEvent(season, code)?.ev ?? null));
  const [cachedAt, setCachedAt] = useState<number | null>(() => (isSample ? null : cachedEvent(season, code)?.at ?? null));
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [missing, setMissing] = useState(false);

  const refresh = useCallback(async () => {
    if (isSample) return;
    setStatus({ text: 'Loading from FTCScout…' });
    try {
      const fresh = await fetchEvent(season, code, (s) => setStatus({ text: `Loading from FTCScout… ${s}s (it can be slow at busy times)` }));
      if (!fresh) { setMissing(true); setStatus(null); return; }
      setEv(fresh);
      setCachedAt(Date.now());
      setStatus(null);
      try {
        const r = JSON.parse(localStorage.getItem('ftcscout:recent') || '[]').filter((x: { code: string; season: number }) => !(x.code === code && x.season === season));
        localStorage.setItem('ftcscout:recent', JSON.stringify([{ season, code, name: fresh.name }, ...r].slice(0, 8)));
      } catch { /* ignore */ }
    } catch (e) {
      setStatus({ text: (e as Error).message, err: true });
    }
  }, [season, code, isSample]);
  useEffect(() => { refresh(); }, [refresh]);

  const model = useMemo(() => (ev ? computeModel(ev) : null), [ev]);
  const { entries } = useScout();
  const scout = useMemo(() => summarize(entries, season, code, model?.matches), [entries, season, code, model]);
  const [playing, setPlaying] = useState<MatchRow | null>(null);

  if (missing && !ev) return <Card><Empty>No {season} event with code {code} on FTCScout. <a href="#/">Go back</a> and check the season and code.</Empty></Card>;
  if (!model) return <Card><p className={status?.err ? 'bad' : 'muted'}>{status?.text ?? 'Loading…'}</p>{status?.err && <button className="ghost" onClick={refresh}>Try again</button>}</Card>;

  const top = [...model.rows].sort((a, b) => b.epa.tot - a.epa.tot)[0];
  const base = `#/e/${season}/${encodeURIComponent(code)}`;
  const tab = route.team ? 'team' : route.tab;

  return (
    <PlayContext.Provider value={setPlaying}>
      <Card className="evhead">
        <div className="evtop">
          <div>
            <h1>{model.ev.name}</h1>
            <p className="muted"><b>{model.ev.type}</b> · {model.ev.start}{model.ev.end && model.ev.end !== model.ev.start ? ` – ${model.ev.end}` : ''} · {code}</p>
          </div>
          <div className="statbox">
            <div><span>Played</span><b>{model.played}/{model.matches.length}</b></div>
            <div data-tip={`How often the higher pre-match EPA total won (${model.graded} matches)`}><span>EPA accuracy</span><b>{model.acc == null ? '–' : `${Math.round(model.acc * 100)}%`}</b></div>
            <div><span>Top EPA</span><b className="badge">{top ? fmt(top.epa.tot) : '–'}</b></div>
          </div>
        </div>
        <nav className="tabs">
          {TABS.map(([k, l]) => <a key={k} href={`${base}/${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}
          {route.team ? <a aria-current="page" href={`${base}/team/${route.team}`}>Team {route.team}</a> : null}
        </nav>
        <p className={`status ${status?.err ? 'bad' : 'muted'}`}>
          {isSample ? 'Sample event: teams and scores are made up.' : status?.text ?? (cachedAt ? `Updated ${new Date(cachedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '')}
          {!isSample && !status?.text?.startsWith('Loading') && <button className="link" onClick={refresh}>Refresh</button>}
        </p>
      </Card>

      {route.team ? <TeamPage model={model} num={route.team} scout={scout.get(route.team)} all={scout} />
        : tab === 'matches' ? <MatchesTab model={model} scout={scout} />
        : tab === 'scout' ? <Scout model={model} />
        : tab === 'picklist' ? <Picklist model={model} scout={scout} />
        : tab === 'data' ? <DataCheck model={model} entries={entries} />
        : <Rankings model={model} scout={scout} />}

      {tab === 'rankings' && <HowItWorks />}
      {playing && <VideoPlayer key={playing.key} model={model} m={playing} onClose={() => setPlaying(null)} />}
    </PlayContext.Provider>
  );
}

function MatchesTab({ model, scout }: { model: Model; scout: Map<number, ScoutSummary> }) {
  const [only, setOnly] = useState(false);
  const surprising = useMemo(() => model.matches.filter((m) => hasSurprise(model, m, scout)), [model, scout]);
  if (!model.matches.length) return <Card><Empty>No match schedule yet.</Empty></Card>;
  return (
    <>
      <VideoSetup model={model} />
      <Card>
        <div className="card-head">
          <p className="legend muted small">
            <span><i className="surprise up" /> scored more than predicted</span>
            <span><i className="surprise down" /> less</span>
            <span><b className="tn up">1234</b> robot beat its scouted expectation</span>
            <span><b className="tn down">1234</b> fell short, broke down or no-show</span>
          </p>
          <div className="seg small" role="tablist">
            <button role="tab" aria-selected={!only} onClick={() => setOnly(false)}>All matches</button>
            <button role="tab" aria-selected={only} onClick={() => setOnly(true)}>Surprises ({surprising.length})</button>
          </div>
        </div>
        {only && !surprising.length ? <Empty>No surprises yet: every played match landed near its prediction.</Empty>
          : <MatchTable model={model} matches={only ? surprising : model.matches} scout={scout} />}
      </Card>
    </>
  );
}

function HowItWorks() {
  return (
    <Card>
      <details>
        <summary>How EPA and schedule strength work</summary>
        <ul className="how">
          <li><b>Start.</b> Every team starts at half the event's average alliance score (FTC alliances have 2 robots), split into auto, teleop and endgame. Penalty points are left out.</li>
          <li><b>Predict.</b> An alliance's predicted score is the sum of its two EPAs. The match table's Pred column shows that pre-match prediction.</li>
          <li><b>Update.</b> After each match, each team moves by K × (actual − predicted) ÷ 2. K starts at 0.5 and eases to 0.33 by a team's 6th match; playoffs use half.</li>
          <li><b>Odds.</b> A normal curve on the predicted margin, with spread from how far off predictions have been at this event.</li>
          <li><b>Schedule.</b> Puts an average team in each of a team's qualification slots, same partner and opponents, and asks how often it would lose. 50 is average; higher is harder.</li>
          <li><b>Limits.</b> Uses only this event's matches, so ratings are noisy for the first few rounds. Close to Statbotics' EPA in spirit, but not the same model.</li>
        </ul>
      </details>
    </Card>
  );
}
