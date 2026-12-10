import { useMemo } from 'react';
import type { Model } from '../lib/model';
import { useScout, type MatchEntry } from '../lib/store';
import { useSync } from '../lib/sync';
import { Card } from '../components/ui';

/** Sync status and team coverage, for the signed-in member's team, synced via Neon. */
export function TeamAccess({ model }: { model: Model }) {
  return (
    <>
      <Card>
        <div className="card-head"><h2>Team sync</h2><SyncBadge /></div>
        <p className="muted">Scouting, assignments and the picklist sync to every device signed in to your team. Members and roles are on the <a href="/space">Team</a> page. Entries save on this device first, so scouting keeps working offline and sends when you reconnect.</p>
      </Card>
      <Aggregation model={model} />
    </>
  );
}

/** Lead view: who has sent what, and how much of the event is covered. */
function Aggregation({ model }: { model: Model }) {
  const { entries } = useScout();
  const sync = useSync();
  const { rows, coverage, slots, pits } = useMemo(() => {
    const ev = entries.filter((e) => e.event === model.ev.code && e.season === model.ev.season);
    const by = new Map<string, { name: string; match: number; pit: number; last: number }>();
    for (const e of ev) {
      const k = e.scout || 'Unnamed scout';
      const r = by.get(k) ?? { name: k, match: 0, pit: 0, last: 0 };
      if (e.kind === 'match') r.match++;
      else r.pit++;
      r.last = Math.max(r.last, e.at);
      by.set(k, r);
    }
    const played = model.matches.filter((m) => m.played && m.quals);
    const robotSlots = played.reduce((a, m) => a + m.red.length + m.blue.length, 0);
    const covered = new Set(ev.filter((e): e is MatchEntry => e.kind === 'match').map((e) => `${e.match}:${e.team}`));
    const done = played.reduce((a, m) => a + [...m.red, ...m.blue].filter((t) => covered.has(`${m.short}:${t}`)).length, 0);
    return {
      rows: [...by.values()].sort((a, b) => b.last - a.last),
      coverage: robotSlots ? done / robotSlots : null,
      slots: { done, total: robotSlots },
      pits: new Set(ev.filter((e) => e.kind === 'pit').map((e) => e.team)).size,
    };
  }, [entries, model]);
  return (
    <Card>
      <div className="card-head">
        <h2>Main aggregation</h2>
        <p className="muted">{sync.received} entries synced across the team</p>
      </div>
      <div className="statbox wide">
        <div data-tip={`${slots.done} of ${slots.total} robot slots in played qualification matches`}><span>Matches covered</span><b>{coverage == null ? '–' : `${Math.round(coverage * 100)}%`}</b></div>
        <div><span>Pit reports</span><b>{pits}/{model.rows.length}</b></div>
        <div><span>Scouts</span><b>{rows.length}</b></div>
      </div>
      {rows.length ? (
        <div className="scroll">
          <table className="rk">
            <thead><tr><th className="l">Scout</th><th>Match entries</th><th>Pit reports</th><th className="l">Last entry</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td className="l">{r.name}</td><td>{r.match}</td><td>{r.pit}</td>
                  <td className="l muted">{new Date(r.last).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="empty">No scouting has arrived for this event yet.</p>}
    </Card>
  );
}

export function SyncBadge() {
  const s = useSync();
  if (s.status === 'off') return null;
  const role = '';
  const text = {
    connecting: 'Connecting…',
    live: s.pending ? `Syncing ${s.pending}…` : 'Synced',
    offline: s.pending ? `Offline · ${s.pending} waiting` : 'Offline · will sync',
    error: 'Sync problem',
    locked: 'Signed out',
    off: '',
  }[s.status];
  const tip = s.error || (s.lastSync ? `Last synced ${new Date(s.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Not synced yet');
  return <span className={`syncbadge ${s.status}`} data-tip={tip}><i />{role && <b>{role}</b>}{text}</span>;
}

