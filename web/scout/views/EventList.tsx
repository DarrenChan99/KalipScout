// Season events for a region, grouped by week, with the strongest teams registered for each.
import { useEffect, useMemo, useRef, useState } from 'react';
import { cachedList, cachedStats, fetchList, loadStats, REGIONS, regionFromCode, weekOf, type EventList as List, type ListEvent, type ListTeam, type TeamStat, strengthLine } from '../lib/events';
import { tierLook, tierOf } from '../lib/sim';
import { cachedNorcal, isNorcal, loadNorcal, matchNorcal } from '../lib/norcal';
import { Select } from '../components/Select';

const TYPES: Record<string, string> = {
  LeagueMeet: 'League meet', LeagueTournament: 'League tournament', Qualifier: 'Qualifier', Championship: 'Championship',
  NonAdvancement: 'Scrimmage', SuperQualifier: 'Super qualifier', Premier: 'Premier', FIRSTChampionship: 'World championship',
};
const day = (d: string) => new Date(`${d}T12:00:00`);
const md = (d: string, opts: Intl.DateTimeFormatOptions = {}) => day(d).toLocaleDateString([], { month: 'short', day: 'numeric', ...opts });
const dates = (e: ListEvent) => (e.end && e.end !== e.start ? `${md(e.start, { weekday: 'short' })} – ${md(e.end)}` : md(e.start, { weekday: 'short' }));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

function defaultRegion() {
  const saved = localStorage.getItem('ftcscout:region');
  if (saved) return saved;
  try {
    const r = JSON.parse(localStorage.getItem('ftcscout:recent') || '[]')[0];
    return (r && regionFromCode(r.code)) || 'USCA';
  } catch { return 'USCA'; }
}

export function EventList({ season, open }: { season: number; open: (season: number, code: string) => void }) {
  const [region, setRegion] = useState(defaultRegion);
  const [list, setList] = useState<List | null>(() => cachedList(season, region));
  const [status, setStatus] = useState<{ text: string; err?: boolean } | null>(null);
  const [all, setAll] = useState(false);
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setList(cachedList(season, region));
    setStatus({ text: 'Loading events from FIRST…' });
    fetchList(season, region, (s) => live && setStatus({ text: `Loading events from FIRST… ${s}s` }))
      .then((l) => { if (live) { setList(l); setStatus(null); } })
      .catch((e) => live && setStatus({ text: (e as Error).message, err: true }));
    return () => { live = false; };
  }, [season, region, tick]);

  // NorCal: norcalftc.org has registrations long before FIRST posts team lists
  const [nc, setNc] = useState(cachedNorcal);
  const hasNorcal = !!list?.events.some((e) => isNorcal(e.code));
  useEffect(() => { if (hasNorcal) loadNorcal().then((d) => d && setNc(d)); }, [hasNorcal, tick]);
  const events = useMemo<ListEvent[]>(() => {
    if (!list) return [];
    if (!hasNorcal || !nc || nc.season !== season) return list.events;
    const { byCode, unmatched } = matchNorcal(list.events, nc.events);
    const merged = list.events.map((e) => {
      const n = byCode.get(e.code);
      if (!n || e.teams.length) return e;
      return { ...e, teams: n.teams.map((t) => ({ num: t.num, name: t.name })), norcal: { url: n.url, registered: n.registered } };
    });
    const extra = unmatched.filter((n) => n.teams.length).map((n): ListEvent => ({
      code: `NORCAL-${n.qt}`, name: n.name, start: n.date, end: n.date,
      type: /league tournament/i.test(n.name) ? 'LeagueTournament' : 'Qualifier',
      city: n.location.split(' - ').pop() ?? '', stream: null, teams: n.teams,
      norcal: { url: n.url, registered: n.registered, external: true },
    }));
    return [...merged, ...extra];
  }, [list, nc, hasNorcal, season]);

  const [stats, setStats] = useState<Map<number, TeamStat | null>>(() => new Map());
  const [statErr, setStatErr] = useState(false);
  const seasonNow = useRef(season);
  seasonNow.current = season;
  useEffect(() => {
    if (!list) return;
    setStats(cachedStats(season, list.active));
    setStatErr(false);
    // Stats are per season, so any finished batch for this season is good, even from an earlier load
    loadStats(season, events.flatMap((e) => e.teams.map((t) => t.num)), list.active, (m) => seasonNow.current === season && setStats(m))
      .catch(() => seasonNow.current === season && setStatErr(true));
  }, [list, events, season]);

  const pick = (r: string) => { setRegion(r); try { localStorage.setItem('ftcscout:region', r); } catch { /* ignore */ } };

  const weeks = useMemo(() => {
    if (!list) return [];
    const now = today();
    const byWeek = new Map<string, ListEvent[]>();
    for (const e of [...events].sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name)))
      byWeek.set(weekOf(e.start), [...(byWeek.get(weekOf(e.start)) ?? []), e]);
    const thisWeek = weekOf(now);
    const text = q.trim().toLowerCase();
    return [...byWeek.entries()].map(([wk, evs], i) => ({
      wk, n: i + 1, now: wk === thisWeek, past: (evs.every((e) => (e.end || e.start) < now)),
      events: evs.filter((e) => !text || `${e.name} ${e.city} ${e.code}`.toLowerCase().includes(text) || e.teams.some((t) => String(t.num) === text)),
    })).filter((w) => w.events.length && (all || !w.past));
  }, [list, events, q, all]);
  const shown = weeks.reduce((a, w) => a + w.events.length, 0);
  const [strength, setStrength] = useState(() => localStorage.getItem('ftcscout:strength') !== 'off');
  const toggleStrength = () => setStrength((v) => { try { localStorage.setItem('ftcscout:strength', v ? 'off' : 'on'); } catch { /* ignore */ } return !v; });

  // Sticky week bar follows the week in view
  const [cur, setCur] = useState(0);
  useEffect(() => {
    const f = () => {
      let i = 0;
      weeks.forEach((w, k) => { const el = document.getElementById(`wk-${w.wk}`); if (el && el.getBoundingClientRect().top < 140) i = k; });
      setCur(i);
    };
    f();
    window.addEventListener('scroll', f, { passive: true });
    return () => window.removeEventListener('scroll', f);
  }, [weeks]);
  const jump = (wk: string) => {
    const el = document.getElementById(`wk-${wk}`);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 120 });
  };
  const w0 = weeks[Math.min(cur, weeks.length - 1)];

  return (
    <section className="evlist">
      <div className="filters">
        <label className="chipsel">
          <span className="sr">Region</span>
          <Select value={region} onChange={(e) => pick(e.target.value)} aria-label="Region">
            {REGIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </label>
        {weeks.length > 0 && (
          <label className="chipsel">
            <Select value={w0?.wk ?? ''} onChange={(e) => jump(e.target.value)} aria-label="Jump to week">
              {weeks.map((w) => <option key={w.wk} value={w.wk}>Week {w.n} · {md(w.wk)}</option>)}
            </Select>
          </label>
        )}
        <button className={`chipbtn pressable ${all ? '' : 'on'}`} aria-pressed={!all} onClick={() => setAll((v) => !v)}>Upcoming only</button>
        <button className={`chipbtn pressable ${strength ? 'on' : ''}`} aria-pressed={strength} onClick={toggleStrength}>See strength</button>
        <input className="evfilter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name, city or team" />
        {list && <span className="label num">{shown} events</span>}
      </div>
      {statErr && <p className="small bad">Couldn't load every team's strength from FIRST. <button className="link" onClick={() => setTick((t) => t + 1)}>Try again</button></p>}
      {status && <p className={`small ${status.err ? 'bad' : 'muted'}`}>{status.text} {status.err && <button className="link" onClick={() => setTick((t) => t + 1)}>Try again</button>}</p>}

      {!list ? <div className="card sk-table skeleton" /> : !weeks.length ? (
        <div className="card"><p className="empty">{q ? 'No events match that filter.' : all ? 'FIRST lists no competitions for this region and season yet.' : 'No upcoming events. Turn off Upcoming only to see finished ones.'}</p></div>
      ) : (
        <>
          <div className="weekbar glass">
            <div className="weekbar-row">
              <b>Week {w0.n}</b>
              <span className="label">{w0.events.length} event{w0.events.length > 1 ? 's' : ''} · {md(w0.wk)}</span>
              {w0.now && <span className="pill pill-done">This week</span>}
              <span className="grow-space" />
              <span className="num link">{cur + 1}/{weeks.length}</span>
              <button className="iconbtn" aria-label="Previous week" disabled={cur === 0} onClick={() => jump(weeks[cur - 1].wk)}>‹</button>
              <button className="iconbtn" aria-label="Next week" disabled={cur >= weeks.length - 1} onClick={() => jump(weeks[cur + 1].wk)}>›</button>
            </div>
            <div className="weekprog"><i style={{ width: `${((cur + 1) / weeks.length) * 100}%` }} /></div>
          </div>

          {weeks.map((w) => (
            <section key={w.wk} id={`wk-${w.wk}`} className="card flush week">
              <div className="weekhead label">WEEK {w.n} · {w.events.length} EVENT{w.events.length > 1 ? 'S' : ''}{w.now ? ' · THIS WEEK' : ''}</div>
              <ul className="evrows">
                {w.events.map((e) => (
                  <li key={e.code}>
                    <a className="evrow" {...(e.norcal?.external
                      ? { href: e.norcal.url, target: '_blank', rel: 'noreferrer', 'data-tip': 'Not on FIRST yet. Opens the team list on norcalftc.org' }
                      : { href: `/events/${season}/${encodeURIComponent(e.code)}`, onClick: (ev: React.MouseEvent) => { ev.preventDefault(); open(season, e.code); } })}>
                      <span className="evname">
                        <b>{e.name}</b>
                        <span className="label">{[TYPES[e.type] ?? e.type, e.norcal?.external ? 'norcalftc.org' : e.code, e.teams.length ? `${e.teams.length} teams` : ''].filter(Boolean).join(' · ')}
                          {e.norcal && <span className="ncsrc" data-tip={`Registered teams from norcalftc.org (${e.norcal.registered}). FIRST hasn't posted this team list yet.`}> · registered on NorCal FTC</span>}</span>
                      </span>
                      {strength && <Strong teams={e.teams} stats={stats} />}
                      <span className="evwhere muted">{e.city}</span>
                      <span className="evdate num">{dates(e)}</span>
                    </a>
                    {e.stream && <a className="evstream link" href={e.stream} target="_blank" rel="noreferrer" data-tip="Event livestream">▶</a>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="label foot">
            Strength is each team's best single-event OPR this season (from FIRST's results), compared with all {list.active.toLocaleString()} active teams:
            {(['Elite', 'Strong', 'Average', 'Developing'] as const).map((t) => { const k = tierLook(t); return <span key={t} className="legend" style={{ color: k.fg }}><TierIcon k={k} /><b>{t}</b></span>; })}
            Elite top 5%, Strong top 25%. Teams with no results yet this season (dashed) are projected from their rank in the last two seasons, pulled toward average and placed on this season's scoring scale. Up to 4 of the strongest teams going are shown. Click an event to open it.{hasNorcal ? <> For NorCal events FIRST has no team list for yet, teams come from the registrations on <a href="https://www.norcalftc.org/qualifying-tournament-status/" target="_blank" rel="noreferrer">norcalftc.org</a>.</> : null}
          </p>
        </>
      )}
    </section>
  );
}

function TierIcon({ k }: { k: ReturnType<typeof tierLook> }) {
  return <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden fill={k.stroke ? 'none' : 'currentColor'} stroke={k.stroke ? 'currentColor' : 'none'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={k.icon} /></svg>;
}

function Strong({ teams, stats }: { teams: ListTeam[]; stats: Map<number, TeamStat | null> }) {
  if (!teams.length) return <span className="strong label">No teams registered yet</span>;
  const rated = teams.flatMap((t) => { const st = stats.get(t.num); return st ? [{ ...t, ...st }] : []; }).sort((a, b) => b.opr - a.opr);
  if (!rated.length && !teams.every((t) => stats.has(t.num))) return <span className="strong label">Loading strength…</span>;
  if (!rated.length) return <span className="strong label">Not enough results yet this season</span>;
  const strong = rated.filter((t) => t.pct >= 0.75); // top 25% worldwide
  const show = (strong.length ? strong : rated).slice(0, 4);
  const more = (strong.length || rated.length) - show.length;
  return (
    <span className="strong">
      {show.map((t) => {
        const k = tierLook(tierOf(100 * t.pct));
        return (
          <span key={t.num} className={`tchip num${t.proj ? ' proj' : ''}`} data-tip={`${t.name || `Team ${t.num}`}\n${strengthLine(t)}`}
            style={{ color: k.fg, background: k.bg, boxShadow: k.ring ? `inset 0 0 0 1.5px ${k.ring}` : undefined }}>
            <TierIcon k={k} />{t.num}
          </span>
        );
      })}
      {more > 0 && <span className="label">+{more}</span>}
    </span>
  );
}
