'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { cachedEvent, fetchEvent, searchEvents, SEASONS, type EventHit, type RawEvent } from './lib/api';
import { computeModel, type MatchRow, type Model } from './lib/model';
import { outlook, type Outlook } from './lib/sim';
import { SAMPLE_CODE, sampleEvent } from './lib/sample';
import { summarize, useScout, type ScoutSummary } from './lib/store';
import { Card, Empty, go } from './components/ui';
import { Stat } from './components/charts';
import { MatchTable, hasSurprise } from './views/MatchTable';
import { MatchPage } from './views/MatchPage';
import { PlayContext, VideoPlayer, VideoSetup } from './views/Video';
import { Rankings } from './views/Rankings';
import { EventList } from './views/EventList';
import { Preview, PreviewStats, useSeasonStrength, type Strength } from './views/Preview';
import { TeamPage } from './views/TeamPage';
import { Scout, Sync } from './views/Scout';
import { Picklist } from './views/Picklist';
import { DataCheck } from './views/DataCheck';
import { Select } from './components/Select';


export function Home() {
  const [season, setSeason] = useState(() => Number(localStorage.getItem('ftcscout:season') ?? 2026));
  const [code, setCode] = useState('');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<EventHit[] | null>(null);
  const [status, setStatus] = useState('');
  const recent: { season: number; code: string; name: string }[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('ftcscout:recent') || '[]'); } catch { return []; }
  }, []);
  const open = (s: number, c: string) => { localStorage.setItem('ftcscout:season', String(s)); go(`/events/${s}/${encodeURIComponent(c.trim().toUpperCase())}`); };

  return (
    <div className="home">
      <header className="pagehead row-end">
        <div>
          <div className="label">FTC ratings and scouting · data from FIRST</div>
          <h1 className="display">Events</h1>
        </div>
        <label className="chipsel">
          <Select value={season} onChange={(e) => { setSeason(+e.target.value); localStorage.setItem('ftcscout:season', e.target.value); }} aria-label="Season">
            {SEASONS.map((s) => <option key={s.year} value={s.year}>{s.label}</option>)}
          </Select>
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
      <Card className="hero tile">
        <h2>Know the event code?</h2>
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (code.trim()) open(season, code); }}>
          <input aria-label="Event code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. USCAFFFAQ" autoCapitalize="characters" spellCheck={false} />
          <button className="btn btn-primary" type="submit">Open event</button>
        </form>
        <form className="row" onSubmit={async (e) => {
          e.preventDefault();
          if (!q.trim()) return;
          setHits(null);
          try { const h = await searchEvents(season, q.trim(), (s) => setStatus(`Searching… ${s}s`)); setHits(h); setStatus(h.length ? '' : 'No events matched. Try fewer words.'); }
          catch (err) { setStatus((err as Error).message); }
        }}>
          <input className="grow" aria-label="Search by name" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Or search by name, e.g. San Diego league" />
          <button className="btn btn-secondary" type="submit">Search</button>
        </form>
        {status && <p className="muted">{status}</p>}
        {hits && hits.length > 0 && (
          <ul className="hits">{hits.map((h) => (
            <li key={h.code}><button onClick={() => open(season, h.code)}><b>{h.name}</b><span>{h.code} · {h.start} · {h.type}</span></button></li>
          ))}</ul>
        )}
        <p className="small sample">Server down or no event handy? <a href={`/events/2026/${SAMPLE_CODE}`}>Open a sample event with made-up data ▸</a></p>
      </Card>
    </div>
  );
}

