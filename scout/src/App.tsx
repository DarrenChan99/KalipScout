import { useCallback, useEffect, useMemo, useState } from 'react';
import { cachedEvent, fetchEvent, searchEvents, SEASONS, type EventHit, type RawEvent } from './lib/api';
import { computeModel, type MatchRow, type Model } from './lib/model';
import { outlook, type Outlook } from './lib/sim';
import { SAMPLE_CODE, sampleEvent } from './lib/sample';
import { summarize, useScout, type ScoutSummary } from './lib/store';
import { Card, Empty, Tooltip, go } from './components/ui';
import { Logo } from './components/Logo';
import { Sidebar, TabBar, lastEventBase, type Place } from './components/Shell';
import { SyncBadge } from './views/Team';
import { Stat } from './components/charts';
import { MatchTable, hasSurprise } from './views/MatchTable';
import { MatchPage } from './views/MatchPage';
import { PlayContext, VideoPlayer, VideoSetup } from './views/Video';
import { Rankings } from './views/Rankings';
import { EventList } from './views/EventList';
import { cachedNorcal, isNorcal, loadNorcal, norcalFor } from './lib/norcal';
import { Preview, PreviewStats, useSeasonStrength, type Strength } from './views/Preview';
import { TeamPage } from './views/TeamPage';
import { Scout, Sync } from './views/Scout';
import { Picklist } from './views/Picklist';
import { DataCheck } from './views/DataCheck';

type Route = { season: number; code: string; tab: string; team?: number; match?: string } | null;

function parse(hash: string): Route {
  const p = hash.replace(/^#\/?/, '').split('/');
  if (p[0] !== 'e' || !p[1] || !p[2]) return null;
  return {
    season: +p[1], code: decodeURIComponent(p[2]).toUpperCase(), tab: p[3] || 'rankings',
    team: p[3] === 'team' ? +p[4] : undefined, match: p[3] === 'match' ? decodeURIComponent(p[4] ?? '').toUpperCase() : undefined,
  };
}

const TITLES: Record<string, string> = { matches: 'Matches', scout: 'Scout', picklist: 'Picklist', data: 'Data check', sync: 'Team' };

export default function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  const [eventName, setEventName] = useState<string>();
  useEffect(() => {
    const f = () => { setRoute(parse(location.hash)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const place: Place = route
    ? { base: `#/e/${route.season}/${encodeURIComponent(route.code)}`, tab: route.tab }
    : { base: lastEventBase(), tab: 'home' };

  return (
    <div className="app">
      <Tooltip />
      <Sidebar place={place} eventName={route ? eventName : undefined} />
      <div className="content">
        <header className="phonebar glass">
          <a className="brand" href="#/"><Logo size={20} /><b>KalipScout</b></a>
          <span className="grow-space" />
          <SyncBadge />
        </header>
        <main>{route ? <EventView key={`${route.season}/${route.code}`} route={route} onName={setEventName} /> : <Home />}</main>
      </div>
      <TabBar place={place} />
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
      <header className="pagehead row-end">
        <div>
          <div className="label">FTC ratings and scouting · data from FTCScout</div>
          <h1 className="display">Events</h1>
        </div>
        <label className="chipsel">
          <select value={season} onChange={(e) => { setSeason(+e.target.value); localStorage.setItem('ftcscout:season', e.target.value); }} aria-label="Season">
            {SEASONS.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
          </select>
        </label>
      </header>
      {recent.length > 0 && (
        <nav className="recent" aria-label="Recent events">
          <span className="label">Recent</span>
          {recent.map((r) => (
            <button key={r.season + r.code} className="chipbtn pressable" onClick={() => open(r.season, r.code)} data-tip={`${r.code} · ${r.season}`}>{r.name}</button>
          ))}
        </nav>
      )}
      <EventList season={season} open={open} />
      <Card className="hero">
        <h2>Know the event code?</h2>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (code.trim()) open(season, code); }}>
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
    </div>
  );
}

function EventView({ route, onName }: { route: NonNullable<Route>; onName: (n: string) => void }) {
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
  useEffect(() => { if (ev) onName(ev.name); }, [ev, onName]);

  // NorCal: before FTCScout has the team list, use registrations from norcalftc.org
  const [nc, setNc] = useState(cachedNorcal);
  useEffect(() => { if (!isSample && isNorcal(code)) loadNorcal().then((d) => d && setNc(d)); }, [code, isSample]);
  const ncHit = useMemo(() => {
    if (!ev || ev.teams.length || ev.matches.length || !nc || nc.season !== season) return undefined;
    return norcalFor({ code: ev.code, name: ev.name, start: ev.start, type: ev.type, city: ev.location?.city }, nc.events);
  }, [ev, nc, season]);
  const evUse = useMemo(() => (ev && ncHit?.teams.length
    ? { ...ev, teams: ncHit.teams.map((t) => ({ teamNumber: t.num, team: { name: t.name }, stats: null })) }
    : ev), [ev, ncHit]);
  // Season strength (real, or projected from past seasons) seeds each team's starting EPA.
  // Only for current and upcoming events: for old ones, season-wide numbers would include later results.
  const nums = useMemo(() => {
    if (!evUse || isSample || evUse.end < new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10)) return null;
    return [...new Set([...evUse.teams.map((t) => t.teamNumber), ...evUse.matches.flatMap((m) => m.teams.map((x) => x.teamNumber))])].sort((a, b) => a - b);
  }, [evUse, isSample]);
  const strength = useSeasonStrength(season, nums);
  const prior = useMemo(() => {
    if (!strength.stats || !nums) return undefined;
    const m = new Map<number, { tot: number; auto: number; tele: number; eg: number }>();
    for (const n of nums) {
      const x = strength.stats.get(n);
      if (x) m.set(n, { tot: x.opr, ...(x.parts ?? { auto: 0.2 * x.opr, tele: 0.6 * x.opr, eg: 0.2 * x.opr }) });
    }
    return m.size ? m : undefined;
  }, [strength.stats, nums]);
  const model = useMemo(() => (evUse ? computeModel(evUse, prior) : null), [evUse, prior]);
  const look = useMemo(() => (model ? outlook(model) : new Map<number, Outlook>()), [model]);
  const { entries } = useScout();
  const scout = useMemo(() => summarize(entries, season, code, model?.matches), [entries, season, code, model]);
  const [playing, setPlaying] = useState<MatchRow | null>(null);

  if (missing && !ev) return <Card><Empty>No {season} event with code {code} on FTCScout. <a href="#/">Go back</a> and check the season and code.</Empty></Card>;
  if (!model) return <Skeleton text={status?.text} err={status?.err} retry={refresh} />;

  const base = `#/e/${season}/${encodeURIComponent(code)}`;
  const tab = route.team ? 'team' : route.tab;
  const match = route.match ? model.matches.find((m) => m.short === route.match) : undefined;
  const statusLine = (
    <span className={`status ${status?.err ? 'bad' : ''}`}>
      {isSample ? 'Sample event: teams and scores are made up.' : status?.text ?? (cachedAt ? `Updated ${new Date(cachedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '')}
      {!isSample && !status?.text?.startsWith('Loading') && <button className="link" onClick={refresh}>Refresh</button>}
      {ncHit?.teams.length ? <span> · Teams from <a href={ncHit.url} target="_blank" rel="noreferrer">NorCal FTC registration</a> ({ncHit.registered}); FTCScout hasn't posted them yet</span> : null}
    </span>
  );

  return (
    <PlayContext.Provider value={setPlaying}>
      {tab === 'rankings' ? <EventHeader model={model} look={look} status={statusLine} strength={strength} />
        : tab === 'team' || tab === 'match' ? null
        : (
          <header className="pagehead">
            <div className="label"><a className="link" href={`${base}/rankings`}>{model.ev.name}</a> · {statusLine}</div>
            <h1 className="display">{TITLES[tab] ?? 'Rankings'}</h1>
            {tab === 'sync' && <a className="btn secondary sm show-sm fitw" href={`${base}/data`}>Data check: compare scouting with official scores ›</a>}
          </header>
        )}

      {route.team ? <TeamPage model={model} num={route.team} scout={scout.get(route.team)} all={scout} />
        : tab === 'match' ? (match ? <MatchPage model={model} m={match} look={look} scout={scout} /> : <Card><Empty>No match {route.match} at this event. <a href={`${base}/matches`}>All matches</a></Empty></Card>)
        : tab === 'matches' ? <MatchesTab model={model} scout={scout} />
        : tab === 'scout' ? <Scout model={model} />
        : tab === 'sync' ? <Sync model={model} />
        : tab === 'picklist' ? <Picklist model={model} scout={scout} />
        : tab === 'data' ? <DataCheck model={model} entries={entries} />
        : model.played === 0 ? <Preview model={model} s={strength} />
        : <Rankings model={model} scout={scout} look={look} />}

      {tab === 'rankings' && <HowItWorks />}
      {playing && <VideoPlayer key={playing.key} model={model} m={playing} onClose={() => setPlaying(null)} />}
    </PlayContext.Provider>
  );
}

function Skeleton({ text, err, retry }: { text?: string; err?: boolean; retry: () => void }) {
  return (
    <div aria-busy={!err} className="skeleton">
      <div className="sk sk-line" />
      <div className="sk sk-title" />
      <p className={err ? 'bad' : 'muted small'}>{text ?? 'Loading…'} {err && <button className="link" onClick={retry}>Try again</button>}</p>
      <div className="stats">{[0, 1, 2, 3].map((i) => <div key={i} className="card sk-card" />)}</div>
      <div className="card sk-table" />
    </div>
  );
}

function EventHeader({ model, look, status, strength }: { model: Model; look: Map<number, Outlook>; status: React.ReactNode; strength: Strength }) {
  const ev = model.ev;
  const quals = model.matches.filter((m) => m.quals);
  const qPlayed = quals.filter((m) => m.played).length;
  const left = model.matches.filter((m) => !m.played && m.red.length);
  const live = model.played > 0 && left.length > 0;
  const loc = [ev.location?.venue, [ev.location?.city, ev.location?.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  const byTop4 = [...look.entries()].sort((a, b) => b[1].pTop4 - a[1].pTop4)[0];
  const topEpa = [...model.rows].sort((a, b) => b.epa.tot - a.epa.tot)[0];
  const next = left[0];
  const closest = [...left].sort((a, b) => Math.abs(a.pRed - 0.5) - Math.abs(b.pRed - 0.5))[0];
  const base = `#/e/${ev.season}/${encodeURIComponent(ev.code)}`;
  const pct = (p: number) => Math.round(p * 100);
  const upsets = model.matches.filter((m) => m.played && m.scoreRed !== m.scoreBlue && ((m.scoreRed! > m.scoreBlue!) ? m.pRed : 1 - m.pRed) < 0.4);
  const biggest = [...upsets].sort((a, b) => Math.min(a.pRed, 1 - a.pRed) - Math.min(b.pRed, 1 - b.pRed))[0];
  return (
    <header className="evhead">
      <div className="label evmeta">
        {live ? <span className="live"><i />Live</span> : <span>{model.played ? 'Final' : 'Upcoming'}</span>}
        <span>·</span><span>{ev.type}</span>
        <span>·</span><span className="num">{ev.start}{ev.end && ev.end !== ev.start ? ` – ${ev.end}` : ''}</span>
        {loc && <span className="hide-sm">· {loc}</span>}
        <span>·</span><span className="num">{ev.code}</span>
      </div>
      <h1 className="display">{ev.name}</h1>
      <div className="evsub">
        <span className="num">{qPlayed}</span> of <span className="num">{quals.length}</span> quals played · <span className="num">{model.rows.length}</span> teams · {status}
      </div>
      {model.played === 0 ? <PreviewStats model={model} s={strength} /> : (
      <div className="stats">
        {left.length && byTop4 ? (
          <Stat label="Favorite" value={<a href={`${base}/team/${byTop4[0]}`}>{byTop4[0]}</a>} sub={`${pct(byTop4[1].pTop4)}% to finish top 4`} />
        ) : (
          <Stat label="Top EPA" value={topEpa ? <a href={`${base}/team/${topEpa.num}`}>{topEpa.num}</a> : '–'} sub={topEpa ? `${topEpa.epa.tot.toFixed(1)} points a match` : ''} />
        )}
        <Stat label="Prediction accuracy" value={model.acc == null ? '–' : `${pct(model.acc)}%`} sub={`${model.graded} played matches`}
          tip="How often the higher pre-match EPA total won" />
        {next ? (
          <Stat label="Up next" value={<a href={`${base}/match/${next.short}`}>{next.short}</a>} sub={`${next.pRed >= 0.5 ? 'Red' : 'Blue'} ${pct(Math.max(next.pRed, 1 - next.pRed))}% to win`} />
        ) : (
          <Stat label="Matches" value={model.played} sub="all played" />
        )}
        {closest ? (
          <Stat label="Closest upcoming" value={<a href={`${base}/match/${closest.short}`}>{closest.short}</a>}
            sub={`${pct(Math.max(closest.pRed, 1 - closest.pRed))}–${pct(Math.min(closest.pRed, 1 - closest.pRed))} toss-up`} />
        ) : biggest ? (
          <Stat label="Biggest upset" value={<a href={`${base}/match/${biggest.short}`}>{biggest.short}</a>}
            sub={`Winner had a ${pct(Math.min(biggest.pRed, 1 - biggest.pRed))}% chance`} />
        ) : (
          <Stat label="Upsets" value={upsets.length} sub="underdog wins" />
        )}
      </div>
      )}
    </header>
  );
}

function MatchesTab({ model, scout }: { model: Model; scout: Map<number, ScoutSummary> }) {
  const [only, setOnly] = useState(false);
  const surprising = useMemo(() => model.matches.filter((m) => hasSurprise(model, m, scout)), [model, scout]);
  if (!model.matches.length) return <Card><Empty>No match schedule yet.</Empty></Card>;
  return (
    <>
      <VideoSetup model={model} />
      <Card className="flush">
        <div className="card-head pad">
          <p className="legend label">
            <span><i className="surprise up" /> scored more than predicted</span>
            <span><i className="surprise down" /> less</span>
            <span><b className="tn up">1234</b> robot beat its scouted expectation</span>
            <span><b className="tn down">1234</b> fell short, broke down or no-show</span>
          </p>
          <div className="seg" role="tablist">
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
