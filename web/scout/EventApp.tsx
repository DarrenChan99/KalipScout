'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cachedEvent, fetchEvent, searchEvents, SEASONS, type EventHit, type RawEvent } from './lib/api';
import { computeModel, type MatchRow, type Model } from './lib/model';
import { outlook, type Outlook } from './lib/sim';
import { SAMPLE_CODE, sampleEvent } from './lib/sample';
import { summarize, useScout, type ScoutSummary } from './lib/store';
import { Card, Empty, go } from './components/ui';
import { useKeys } from './lib/keys';
import { Planet } from '@/components/ascii/Planet';
import { Stat } from './components/charts';
import { MatchTable, hasSurprise } from './views/MatchTable';
import { MatchPage } from './views/MatchPage';
import { PlayContext, VideoPlayer, VideoSetup } from './views/Video';
import { Awards, hasAwards } from './views/Awards';
import { Rankings } from './views/Rankings';
import { EventList } from './views/EventList';
import { cachedNorcal, isNorcal, loadNorcal, norcalFor } from './lib/norcal';
import { Preview, PreviewStats, useSeasonStrength, type Strength } from './views/Preview';
import { TeamPage } from './views/TeamPage';
import { Scout, Sync } from './views/Scout';
import { Picklist } from './views/Picklist';
import { DataCheck } from './views/DataCheck';
import { resumeSync, useSync } from './lib/sync';
import { useTeam } from '@/lib/team-client';
import { Icon, type IconName } from '@/components/Icon';
import { SignedOut } from '../components/app/SignedOut';


const TITLES: Record<string, string> = { matches: 'Matches', awards: 'Awards', scout: 'Scout', picklist: 'Picklist', data: 'Data check', sync: 'Team' };

export type Route = { season: number; code: string; tab: string; team?: number; match?: string };

/** /events/{season}/{code}/{tab}/{arg} → route (was Kyvan's #/e/… hash router). */
export function parseRoute(path: string): Route | null {
  const p = path.split('/').filter(Boolean).slice(1);
  if (!p[0] || !p[1] || !/^\d{4}$/.test(p[0])) return null;
  return {
    season: +p[0], code: decodeURIComponent(p[1]).toUpperCase(), tab: p[2] || 'rankings',
    team: p[2] === 'team' ? +p[3] : undefined, match: p[2] === 'match' ? decodeURIComponent(p[3] ?? '').toUpperCase() : undefined,
  };
}

const TABS = [['rankings', 'Rankings'], ['matches', 'Matches'], ['awards', 'Awards'], ['scout', 'Scout'], ['picklist', 'Picklist'], ['data', 'Data check'], ['sync', 'Team']] as const;
// Rankings, Matches and Awards are open to anyone; the rest is the team's own scouting, behind sign-in.
const GUEST_TABS = new Set(['rankings', 'matches', 'awards']);
const TAB_ICON: Record<string, IconName> = { rankings: 'rank', matches: 'swords', awards: 'ribbon', scout: 'scout', picklist: 'pick', data: 'data', sync: 'team' };
/** Event tabs as chunky buttons; keys 1–7 open the visible ones in order (spec 012 FR-9). The Scout tab owns the keyboard. */
function EventTabs({ base, tab, guest, awards }: { base: string; tab: string; guest: boolean; awards: boolean }) {
  const on = tab === 'team' ? 'rankings' : tab === 'match' ? 'matches' : tab;
  const open = TABS.filter(([k]) => (k !== 'awards' || awards) && (!guest || GUEST_TABS.has(k)));
  const href = (k: string) => (k === 'rankings' ? base : `${base}/${k}`);
  const keyOf = new Map(open.map(([k], i) => [k as string, String(i + 1)]));
  useKeys(on === 'scout' ? {} : Object.fromEntries(open.map(([k], i) => [String(i + 1), () => go(href(k))])));
  return (
    <nav className="evtabs" aria-label="Event sections">
      {TABS.filter(([k]) => k !== 'awards' || awards).map(([k, l]) => guest && !GUEST_TABS.has(k)
        ? <a key={k} href="/login" className="pressable locked" data-tip="Sign in with your team to scout"><Icon k={TAB_ICON[k]} size={17} />{l}<LockIcon /></a>
        : <a key={k} href={href(k)} role="tab" aria-selected={on === k}><Icon k={TAB_ICON[k]} size={17} />{l}<span className="kb">{keyOf.get(k)}</span></a>)}
      {guest && <a href="/login" className="pressable signin">Sign in</a>}
    </nav>
  );
}
const LockIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </svg>
);

export function EventView({ route }: { route: Route }) {
  const onName = useCallback((_n: string) => {}, []);
  const [team] = useTeam();
  const guest = team?.status === 401; // signed out, with sign-in turned on
  useEffect(() => { if (team && !guest) void resumeSync(); }, [team, guest]);
  const { season, code } = route;
  const isSample = code === SAMPLE_CODE;
  const [ev, setEv] = useState<RawEvent | null>(() => (isSample ? sampleEvent() : cachedEvent(season, code)?.ev ?? null));
  const [cachedAt, setCachedAt] = useState<number | null>(() => (isSample ? null : cachedEvent(season, code)?.at ?? null));
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [missing, setMissing] = useState(false);

  const refresh = useCallback(async () => {
    if (isSample) return;
    setStatus({ text: 'Loading from FIRST…' });
    try {
      const fresh = await fetchEvent(season, code, (s) => setStatus({ text: `Loading from FIRST… ${s}s` }));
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

  // NorCal: before FIRST posts the team list, use registrations from norcalftc.org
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
  const sync = useSync();
  const scout = useMemo(() => summarize(entries, season, code, model?.matches), [entries, season, code, model]);
  const [playing, setPlaying] = useState<MatchRow | null>(null);

  useKeys(isSample || route.tab === 'scout' ? {} : { r: () => { void refresh(); } });

  if (missing && !ev) return <Card><Empty>No {season} event with code {code} in FIRST's records. <a href="/events">Go back</a> and check the season and code.</Empty></Card>;
  if (!model) return <Skeleton text={status?.text} err={status?.err} retry={refresh} />;

  const base = `/events/${season}/${encodeURIComponent(code)}`;
  const tab = route.team ? 'team' : route.tab;
  const match = route.match ? model.matches.find((m) => m.short === route.match) : undefined;
  const statusLine = (
    <span className={`status ${status?.err ? 'bad' : ''}`}>
      {isSample ? 'Sample event: teams and scores are made up.' : status?.text ?? (cachedAt ? `Updated ${new Date(cachedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '')}
      {!isSample && !status?.text?.startsWith('Loading') && <button className="ghost small" onClick={refresh}>Refresh <span className="kb">R</span></button>}
      {ncHit?.teams.length ? <span> · Teams from <a href={ncHit.url} target="_blank" rel="noreferrer">NorCal FTC registration</a> ({ncHit.registered}); FIRST hasn't posted them yet</span> : null}
    </span>
  );

  return (
    <PlayContext.Provider value={setPlaying}>
      <EventTabs base={base} tab={tab} guest={guest} awards={hasAwards(model.ev, model.rows.length)} />
      {sync.status === 'locked' && <SignedOut />}
      {tab === 'rankings' ? <EventHeader model={model} look={look} status={statusLine} strength={strength} />
        : tab === 'team' || tab === 'match' ? null
        : (
          <header className="pagehead">
            <div className="label"><a className="link" href={`${base}/rankings`}>{model.ev.name}</a> · {statusLine}</div>
            <h1 className="display">{TITLES[tab] ?? 'Rankings'}</h1>
          </header>
        )}

      {route.team ? <TeamPage model={model} num={route.team} scout={scout.get(route.team)} all={scout} />
        : tab === 'match' ? (match ? <MatchPage model={model} m={match} look={look} scout={scout} /> : <Card><Empty>No match {route.match} at this event. <a href={`${base}/matches`}>All matches</a></Empty></Card>)
        : tab === 'awards' ? <Awards model={model} />
        : tab === 'matches' ? <MatchesTab model={model} scout={scout} />
        : guest && ['scout', 'sync', 'picklist', 'data'].includes(tab) ? <Card><Empty>Scouting is for team members. <a href="/login">Sign in</a> to scout, <a href="/scout/demo">try the demo</a>, or keep browsing <a href={base}>rankings</a> and <a href={`${base}/matches`}>matches</a>.</Empty></Card>
        : tab === 'scout' ? <Scout model={model} />
        : tab === 'sync' ? <Sync model={model} />
        : tab === 'picklist' ? <Picklist model={model} scout={scout} look={look} />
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
  const base = `/events/${ev.season}/${encodeURIComponent(ev.code)}`;
  const pct = (p: number) => Math.round(p * 100);
  const upsets = model.matches.filter((m) => m.played && m.scoreRed !== m.scoreBlue && ((m.scoreRed! > m.scoreBlue!) ? m.pRed : 1 - m.pRed) < 0.4);
  const biggest = [...upsets].sort((a, b) => Math.min(a.pRed, 1 - a.pRed) - Math.min(b.pRed, 1 - b.pRed))[0];
  return (
    <header className="evhead">
      <div className="evtop">
      <div className="evtitle">
      <div className="evmeta">
        {live ? <span className="evstate live"><i />LIVE</span> : <span className="evstate">{model.played ? 'FINAL' : 'UPCOMING'}</span>}
        <span>{ev.type}</span>
        <span>·</span><span className="num">{ev.start}{ev.end && ev.end !== ev.start ? ` – ${ev.end}` : ''}</span>
        {loc && <span className="hide-sm">· {loc}</span>}
        <span>·</span><span className="num">{ev.code}</span>
      </div>
      <h1 className="display">{ev.name}</h1>
      <div className="evsub">
        <span><b className="num">{qPlayed}</b> of <b className="num">{quals.length}</b> quals played</span><span><b className="num">{model.rows.length}</b> teams</span>{status}
      </div>
      </div>
      <Planet className="evplanet" />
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
          <p className="legend label keychips">
            <span><i className="surprise up" /> Scored above prediction</span>
            <span><i className="surprise down" /> Scored below</span>
            <span><b className="tn up">1234</b> Robot beat its scouted expectation</span>
            <span><b className="tn down">1234</b> Robot fell short, broke down or no-show</span>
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
          <li><b>Swing.</b> How erratic a team is: each match, what it added (alliance score minus its partners' EPAs going in), then the spread of those as ± points. Steady, Mixed or Erratic is against the other teams here: the steadiest third, middle third and most erratic third. Needs 3 matches.</li>
          <li><b>Limits.</b> Uses only this event's matches, so ratings are noisy for the first few rounds. Close to Statbotics' EPA in spirit, but not the same model.</li>
        </ul>
      </details>
    </Card>
  );
}
