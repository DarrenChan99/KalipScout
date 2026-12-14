'use client';
// /scout: the way into match and pit scouting, which live in each event's Scout tab. Picks the event you're most
// likely scouting (your team's event that's on now, else the last event you opened, else your team's next one) and
// puts Match and Pit buttons right there, with your other recent events underneath.
import { useEffect, useMemo, useState } from 'react';
import { SEASONS } from '../lib/api';
import { teamSeason } from '../lib/ftcscout';
import { useTeam } from '@/lib/team-client';
import { Card } from '../components/ui';
import { cachedEvent } from '../lib/api';
import { computeModel, type MatchRow } from '../lib/model';
import { SAMPLE_CODE, sampleEvent } from '../lib/sample';
import { sameName, useBoard } from '../lib/board';
import { useScout, type MatchEntry } from '../lib/store';
import { resumeSync, useSync } from '../lib/sync';
import { Icon } from '@/components/Icon';
import { ScoutSwitch } from '@/components/app/ScoutSwitch';
import { SLOT_NAMES, teamAt } from './Assign';

type Ev = { season: number; code: string; name: string; when?: string };
const SEASON = SEASONS[0].year;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const day = (d?: string) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
const href = (e: Ev, sub = '') => `/events/${e.season}/${encodeURIComponent(e.code)}/scout${sub ? `?sub=${sub}` : ''}`;

export function ScoutStart() {
  const [t] = useTeam();
  // Signed in: start syncing so the assignment board is current
  useEffect(() => { if (t && t.status === 200) void resumeSync(); }, [t]);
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
        <ScoutSwitch className="ss-switch" />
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
            <div className="ss-why"><i /><b>{why}</b>{pick.when ? ` · ${day(pick.when)}` : ''}</div>
            <div className="ss-name"><h2>{pick.name}</h2><span className="num">{pick.code}</span></div>
            <div className="scoutgo">
              <a className="scoutbig main" href={href(pick)}><Icon k="match" size={34} /><span><b>Match scouting</b><small>One robot, one match at a time</small></span></a>
              <a className="scoutbig" href={href(pick, 'pit')}><Icon k="pit" size={34} /><span><b>Pit scouting</b><small>Robot, drivetrain, what it can do</small></span></a>
            </div>
            <p className="small ss-links"><a href={href(pick, 'assign')}>Scouting assignments ▸</a><a href={`/events/${pick.season}/${encodeURIComponent(pick.code)}`}>Event rankings ▸</a></p>
          </section>
        )}
      <PracticeCard />
      {pick && (
        <div className="ss-cols">
          <MyAssignments ev={pick} />
          {others.length > 0 && (
            <section className="card flush ss-others" aria-label="Other events">
              <h2 className="pad">Other events</h2>
              <ul className="scoutother">
                {others.map((e) => (
                  <li key={`${e.season}/${e.code}`}><a href={href(e)}><b>{e.name}</b><span className="muted small num">{e.code}{e.when ? ` · ${day(e.when)}` : ''}</span></a> <a href={href(e, 'pit')}>Pit</a></li>
                ))}
              </ul>
              <p className="muted small pad foot">Scouting somewhere else? <a href="/events">Find the event</a> and open its Scout tab.</p>
            </section>
          )}
        </div>
      )}
      <p className="muted small">New to scouting? <a href="/scout/demo">Practice on a demo event</a>. Nothing there is sent to your team.</p>
    </>
  );
}

const clock = (ms: number | null) => (ms == null ? '' : new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));

/** Your assigned matches at this event, not yet scouted, each a link straight into the form at that match and robot. */
function MyAssignments({ ev }: { ev: Ev }) {
  const { scout, entries } = useScout();
  const { me } = useSync();
  const name = scout.trim() || me;
  const board = useBoard(ev.season, ev.code);
  // The schedule (teams, times, what's been played) comes from the event as last loaded on this device.
  const matches = useMemo(() => {
    const raw = ev.code === SAMPLE_CODE ? sampleEvent() : cachedEvent(ev.season, ev.code)?.ev;
    return raw ? computeModel(raw).matches : null;
  }, [ev.season, ev.code]);
  const mine = useMemo(() => {
    if (!name) return [];
    const byShort = new Map((matches ?? []).map((m) => [m.short, m] as const));
    const done = new Set(entries.filter((e): e is MatchEntry => e.kind === 'match' && e.event === ev.code && e.season === ev.season).map((e) => `${e.match}:${e.team}`));
    const out: { short: string; slot: number; m: MatchRow | undefined; team: number; order: number }[] = [];
    for (const [short, row] of Object.entries(board.assign)) {
      const m = byShort.get(short);
      row?.forEach((n, slot) => {
        if (!sameName(n, name)) return;
        const team = m ? teamAt(m, slot) : 0;
        if (m?.played || done.has(`${short}:${team}`)) return;
        out.push({ short, slot, m, team, order: m ? (matches ?? []).indexOf(m) : Number(short.replace(/\D/g, '')) || 0 });
      });
    }
    return out.sort((a, b) => a.order - b.order);
  }, [board, name, matches, entries, ev.code, ev.season]);
  const anyAssigned = Object.keys(board.assign).length > 0;
  if (!anyAssigned) return null;
  if (!name) return <section className="card myassign"><p className="small muted myassign-note">Your lead has made assignments. <a href={href(ev)}>Enter your name</a> to see yours.</p></section>;
  if (!mine.length) return <section className="card myassign"><p className="small muted myassign-note">Nothing left assigned to {name} here.</p></section>;
  const onField = matches?.findIndex((m) => !m.played) ?? -1;
  return (
    <section className="card flush myassign" aria-label="My assignments">
      <div className="card-head pad"><h2>My assignments</h2><span className="muted small">Assigned to <b>{name}</b> · <b className="num">{mine.length}</b> to go</span></div>
      <ul>
        {mine.slice(0, 8).map((a, i) => {
          const away = a.m && onField >= 0 ? (matches ?? []).indexOf(a.m) - onField : null;
          return (
            <li key={`${a.short}:${a.slot}`}>
              <a className={i === 0 ? 'next' : ''} href={`${href(ev)}?match=${encodeURIComponent(a.short)}&slot=${a.slot}`}>
                <b className="num">{a.m?.label ?? a.short}</b>
                <span className={`pos ${a.slot < 2 ? 'red' : 'blue'}`}>{SLOT_NAMES[a.slot]}</span>
                {a.team ? <span className="num">{a.team}</span> : null}
                <span className="muted small">{[i === 0 ? 'Next' : '', a.m?.sched ? clock(a.m.sched) : '', away === 0 ? 'on the field now' : away && away > 0 ? `${away} away` : ''].filter(Boolean).join(' · ')}</span>
                <span className="go" aria-hidden>Scout →</span>
              </a>
            </li>
          );
        })}
      </ul>
      {mine.length > 8 && <p className="small muted pad foot">and {mine.length - 8} more in <a href={href(ev, 'assign')}>Assignments</a></p>}
    </section>
  );
}

/** Your own robot's practice runs, one tap away from match scouting (spec 013). */
function PracticeCard() {
  const runs = useScout().entries.filter((e) => e.kind === 'practice').sort((a, b) => b.at - a.at);
  const last = runs[0];
  return (
    <section className="card ss-practice" aria-label="Practice runs">
      <span className="ss-practice-ic" aria-hidden><Icon k="practice" size={26} /></span>
      <div className="ss-practice-tx">
        <b>Practice runs</b>
        <small>{last ? `${runs.length} run${runs.length === 1 ? '' : 's'} · last: ${last.name}` : 'Time your own robot with match sounds and see cycle times'}</small>
      </div>
      <a className="ghost" href="/practice">All runs</a>
      <a className="primary" href="/practice/new">New run</a>
    </section>
  );
}
