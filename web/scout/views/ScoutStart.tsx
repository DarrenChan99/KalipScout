'use client';
// /scout: the way into match and pit scouting, which live in each event's Scout tab. Picks the event you're most
// likely scouting (your team's event that's on now, else the last event you opened, else your team's next one) and
// puts Match and Pit buttons right there, with your other recent events underneath.
import { useEffect, useMemo, useState } from 'react';
import { SEASONS } from '../lib/api';
import { teamSeason } from '../lib/ftcscout';
import { useTeam } from '@/lib/team-client';
import { Card } from '../components/ui';

type Ev = { season: number; code: string; name: string; when?: string };
const SEASON = SEASONS[0].year;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (d?: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
const href = (e: Ev, sub = '') => `/events/${e.season}/${encodeURIComponent(e.code)}/scout${sub ? `?sub=${sub}` : ''}`;

export function ScoutStart() {
  const [t] = useTeam();
  const num = t?.team?.ftcNumber ?? (t && !t.me && t.status !== 401 ? 23346 : null); // sign-in off: the home team
  const recent: Ev[] = useMemo(() => {
    try { return JSON.parse(localStorage.getItem('ftcscout:recent') || '[]'); } catch { return []; }
  }, []);
  const [mine, setMine] = useState<{ now: Ev | null; next: Ev | null } | null | undefined>(undefined);

  useEffect(() => {
    if (!num) { if (t) setMine(null); return; }
    let live = true;
    teamSeason(num, SEASON).then((d) => {
      if (!live) return;
      const today = new Date(), soon = iso(new Date(today.getTime() - 3 * 864e5)), now = iso(today);
      const ev = (d?.events ?? []).map((e) => ({ season: SEASON, code: e.code, name: e.name, when: e.start })).sort((a, b) => a.when.localeCompare(b.when));
      setMine({ now: ev.filter((e) => e.when <= now && e.when >= soon).at(-1) ?? null, next: ev.find((e) => e.when > now) ?? null });
    }, () => live && setMine(null));
    return () => { live = false; };
  }, [num, t]);

  const pick = mine?.now ?? recent[0] ?? mine?.next ?? null;
  const why = !pick ? '' : pick === mine?.now ? `${num} is at this event now` : pick === recent[0] ? 'The last event you opened' : `${num}'s next event`;
  const others = [...recent, ...(mine?.next ? [mine.next] : [])].filter((e, i, a) => pick && !(e.code === pick.code && e.season === pick.season) && a.findIndex((x) => x.code === e.code && x.season === e.season) === i).slice(0, 6);

  return (
    <>
      <header>
        <div className="label">Match and pit scouting</div>
        <h1 className="display">Scout</h1>
      </header>
      {mine === undefined && !recent.length ? <p className="muted">Finding your event…</p>
        : !pick ? (
          <Card>
            <h2>Pick the event you're scouting</h2>
            <p className="muted">Scouting happens inside an event. Open one and its Scout tab has match scouting, pit scouting and assignments.</p>
            <p><a className="primary" href="/events">Browse events</a></p>
          </Card>
        ) : (
          <section className="card scoutstart">
            <div className="label">{why}{pick.when ? ` · ${day(pick.when)}` : ''}</div>
            <h2 className="big">{pick.name}</h2>
            <p className="muted small num">{pick.code}</p>
            <div className="scoutgo">
              <a className="primary scoutbig" href={href(pick)}><b>Match scouting</b><span>One robot, one match at a time</span></a>
              <a className="primary scoutbig alt" href={href(pick, 'pit')}><b>Pit scouting</b><span>Robot, drivetrain, what it can do</span></a>
            </div>
            <p className="small"><a href={href(pick, 'assign')}>Scouting assignments</a> · <a href={`/events/${pick.season}/${encodeURIComponent(pick.code)}`}>Event rankings</a></p>
          </section>
        )}
      {others.length > 0 && (
        <section>
          <div className="label">Other events</div>
          <ul className="scoutother">
            {others.map((e) => (
              <li key={`${e.season}/${e.code}`}><a href={href(e)}><b>{e.name}</b> <span className="muted small num">{e.code}{e.when ? ` · ${day(e.when)}` : ''}</span></a> <a className="small" href={href(e, 'pit')}>Pit</a></li>
            ))}
          </ul>
        </section>
      )}
      {pick && <p className="muted small">Scouting somewhere else? <a href="/events">Find the event</a> and open its Scout tab.</p>}
    </>
  );
}
