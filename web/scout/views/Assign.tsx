// Match assignments: leads decide who scouts which robot in which match; each scout sees their own list.
import { useMemo, useState } from 'react';
import type { MatchRow, Model } from '../lib/model';
import { autoAssign, sameName, saveBoard, useBoard } from '../lib/board';
import { useScout, type MatchEntry } from '../lib/store';
import { syncConfigured, useSync } from '../lib/sync';
import { Card, Empty } from '../components/ui';
import { useCanEdit } from './Video';
import { Select } from '../components/Select';

export const SLOT_NAMES = ['Red 1', 'Red 2', 'Blue 1', 'Blue 2'];
export const teamAt = (m: MatchRow, i: number) => (i < 2 ? m.red[i] : m.blue[i - 2]) ?? 0;
const clock = (ms: number | null) => (ms == null ? '' : new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
const quals = (model: Model) => model.matches.filter((m) => m.quals);

/** The current scout's assignments at this event, in match order. */
export function useMyAssignments(model: Model) {
  const { scout } = useScout();
  const board = useBoard(model.ev.season, model.ev.code);
  return useMemo(() => {
    const out: { m: MatchRow; slot: number }[] = [];
    if (!scout.trim()) return out;
    for (const m of model.matches) {
      const row = board.assign[m.short];
      row?.forEach((n, slot) => { if (sameName(n, scout)) out.push({ m, slot }); });
    }
    return out;
  }, [model, board, scout]);
}

/** "Your matches" for a scout: what to scout and when. */
export function MyMatches({ model, onPick, current }: { model: Model; onPick: (match: string, slot: number) => void; current?: string }) {
  const { scout, entries } = useScout();
  const mine = useMyAssignments(model);
  const board = useBoard(model.ev.season, model.ev.code);
  const [showDone, setShowDone] = useState(false);
  const anyAssigned = Object.keys(board.assign).length > 0;
  if (!anyAssigned) return null;
  const list = model.matches;
  const onField = list.findIndex((m) => !m.played);
  const done = new Set(entries.filter((e): e is MatchEntry => e.kind === 'match' && e.event === model.ev.code && e.season === model.ev.season).map((e) => `${e.match}:${e.team}`));
  const upcoming = mine.filter(({ m }) => !m.played);
  const past = mine.filter(({ m }) => m.played);
  const next = upcoming[0];
  return (
    <section className="tile mine">
      <div className="card-head">
        <h2>{scout ? `${scout}'s matches` : 'Your matches'}</h2>
        <p className="muted">{mine.length ? <><b className="num">{upcoming.length}</b> to go · <b className="num">{past.length}</b> played</> : ''}</p>
      </div>
      {!scout.trim() ? <Empty>Enter your name at the top to see the matches assigned to you.</Empty>
        : !mine.length ? <Empty>No matches assigned to {scout}. Check the spelling matches what your lead used.</Empty> : (
          <>
            {next && (() => {
              const away = onField >= 0 ? list.indexOf(next.m) - onField : 0;
              return (
                <p className="nextup">
                  <b>Next: {next.m.label}</b>, {SLOT_NAMES[next.slot]}, team {teamAt(next.m, next.slot)}
                  {next.m.sched ? ` · about ${clock(next.m.sched)}` : ''}
                  {away > 0 ? ` · ${away} match${away > 1 ? 'es' : ''} away` : away === 0 ? ' · on the field now' : ''}
                </p>
              );
            })()}
            <ul className="mylist">
              {[...upcoming, ...(showDone ? past : [])].map(({ m, slot }) => {
                const team = teamAt(m, slot);
                const ok = done.has(`${m.short}:${team}`);
                return (
                  <li key={m.key + slot}>
                    <button className={`${current === m.short ? 'cur' : ''} ${m.played ? 'past' : ''}`} onClick={() => onPick(m.short, slot)}>
                      <b>{m.short}</b>
                      <span className={`pos ${slot < 2 ? 'red' : 'blue'}`}>{SLOT_NAMES[slot]}</span><span className="num">{team || '?'}</span>
                      <span className="muted">{clock(m.sched)}</span>
                      {ok && <span className="ok">Saved</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {past.length > 0 && <button className="linkbtn small" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide played matches' : `Show ${past.length} played`}</button>}
          </>
        )}
    </section>
  );
}

/** Lead view: build and edit the assignment grid. */
export function Assignments({ model }: { model: Model }) {
  const board = useBoard(model.ev.season, model.ev.code);
  const sync = useSync();
  const { scout, entries } = useScout();
  const canEdit = useCanEdit();
  // Team members, plus scouts we've heard from at this event (names travel with synced entries).
  const roster = useMemo(() => [...new Set([...sync.roster.map((m) => m.name), ...entries.filter((e) => e.event === model.ev.code).map((e) => e.scout)].filter(Boolean))], [sync.roster, entries, model.ev.code]);
  const ms = quals(model);
  const save = (f: (a: Record<string, string[]>) => Record<string, string[]>) =>
    saveBoard(model.ev.season, model.ev.code, (b) => ({ ...b, assign: f(b.assign) }));

  // Everyone we know: scouts who've sent entries, names already used, names added here.
  const [extra, setExtra] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('kalipscout:names') || '[]'); } catch { return []; } });
  const names = useMemo(() => {
    const all = [...roster, scout, ...Object.values(board.assign).flat(), ...extra].map((n) => n.trim()).filter(Boolean);
    const seen = new Map<string, string>();
    for (const n of all) if (!seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n);
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [roster, scout, board.assign, extra]);
  const [picked, setPicked] = useState<string[] | null>(null);
  const chosen = picked ?? names.filter((n) => roster.some((m) => sameName(m, n)) || extra.some((x) => sameName(x, n)));
  const [newName, setNewName] = useState('');
  const firstOpen = Math.max(0, ms.findIndex((m) => !m.played));
  const [from, setFrom] = useState(firstOpen);
  const [ask, setAsk] = useState(false);

  const counts = new Map<string, number>();
  for (const row of Object.values(board.assign)) for (const n of row) if (n) counts.set(n.toLowerCase(), (counts.get(n.toLowerCase()) ?? 0) + 1);
  const filled = ms.reduce((a, m) => a + (board.assign[m.short]?.filter(Boolean).length ?? 0), 0);

  if (!ms.length) return <Card><Empty>The qualification schedule isn't posted yet. Assign matches once it is.</Empty></Card>;

  return (
    <>
      {!canEdit && <Card><p className="muted">Only lead scouts and admins can change assignments. Yours are under <b>Match scouting</b>.</p></Card>}
      {canEdit && (
        <Card>
          <div className="card-head">
            <h2>Who's scouting?</h2>
            <p className="muted"><b className="num">{filled}</b> of <b className="num">{ms.length * 4}</b> robot slots assigned</p>
          </div>
          {syncConfigured && sync.status === 'off' && <p className="bad small">Team sync is off, so these stay on this device. Join your team in the Team tab so scouts get them automatically.</p>}
          <div className="whobox">
            <span className="muted small">Tap to include. Names come from people who joined the team.</span>
            <div className="chips pick">
              {names.map((n) => (
                <button key={n} aria-pressed={chosen.some((c) => sameName(c, n))}
                  onClick={() => setPicked(chosen.some((c) => sameName(c, n)) ? chosen.filter((c) => !sameName(c, n)) : [...chosen, n])}>
                  {n}{counts.get(n.toLowerCase()) ? <small> · {counts.get(n.toLowerCase())}</small> : null}
                </button>
              ))}
              <form className="addname" onSubmit={(e) => {
                e.preventDefault();
                const n = newName.trim();
                if (!n || names.some((x) => sameName(x, n))) return;
                const next = [...extra, n];
                setExtra(next);
                localStorage.setItem('kalipscout:names', JSON.stringify(next));
                setPicked([...chosen, n]);
                setNewName('');
              }}>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Add a name" maxLength={40} />
                <button className="ghost small" disabled={!newName.trim()}>Add</button>
              </form>
            </div>
          </div>
          <div className="row fillrow">
            <label className="inline">Starting at
              <Select value={from} onChange={(e) => setFrom(+e.target.value)}>
                {ms.map((m, i) => <option key={m.key} value={i}>{m.label}{m.played ? ' (played)' : ''}{m.sched ? ` · ${clock(m.sched)}` : ''}</option>)}
              </Select>
            </label>
            <button className="primary" disabled={!chosen.length} onClick={() => {
              const plan = autoAssign(ms.map((m) => m.short), chosen, from);
              save((a) => ({ ...a, ...plan }));
            }}>Fill from {ms[from]?.short}</button>
            {ask ? (
              <span className="confirm"><span className="muted small">Clear every assignment?</span>
                <button className="danger" onClick={() => { save(() => ({})); setAsk(false); }}>Clear</button>
                <button className="ghost small" onClick={() => setAsk(false)}>Keep</button></span>
            ) : <button className="ghost" disabled={!filled} onClick={() => setAsk(true)}>Clear all</button>}
          </div>
          <p className="muted small fillnote">
            {chosen.length < 4 ? `With ${chosen.length} scout${chosen.length === 1 ? '' : 's'}, ${4 - chosen.length} robot${4 - chosen.length === 1 ? '' : 's'} per match go unscouted.`
              : chosen.length > 4 ? `With ${chosen.length} scouts, people take turns: each scouts about ${Math.round((4 / chosen.length) * 100)}% of matches and keeps the same position when they can.`
              : 'Four scouts: everyone scouts every match, each on one position.'}
            {' '}Fill replaces assignments from that match on; earlier ones stay. Change any slot below.
          </p>
        </Card>
      )}
      <Card className="flush">
        <div className="scroll">
          <table className="rk fieldtbl assign">
            <thead><tr><th className="l">Match</th><th className="l">Time</th>{SLOT_NAMES.map((s, i) => <th key={s} className={`l ${i < 2 ? 'red' : 'blue'}`}>{s}</th>)}</tr></thead>
            <tbody>
              {ms.map((m) => {
                const row = board.assign[m.short] ?? ['', '', '', ''];
                return (
                  <tr key={m.key} className={m.played ? 'dim' : ''}>
                    <td className="l"><b className="num">{m.short}</b></td>
                    <td className="l muted num">{clock(m.sched)}</td>
                    {SLOT_NAMES.map((_, i) => (
                      <td key={i} className="l">
                        <span className={`tn ${i < 2 ? 'red' : 'blue'}`}>{teamAt(m, i) || '–'}</span>{' '}
                        {canEdit ? (
                          <Select className={`slotpick ${sameName(row[i] ?? '', scout) ? 'me' : ''}`} value={names.find((n) => sameName(n, row[i] ?? '')) ?? ''} onChange={(e) => save((a) => {
                            const r = [...(a[m.short] ?? ['', '', '', ''])];
                            r[i] = e.target.value;
                            return { ...a, [m.short]: r };
                          })}>
                            <option value="">Nobody</option>
                            {names.map((n) => <option key={n} value={n}>{n}</option>)}
                          </Select>
                        ) : <span className={sameName(row[i] ?? '', scout) ? 'me' : 'muted'}>{row[i] || '–'}</span>}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="muted small foot pad">Played matches are dimmed. Only lead scouts and admins can change assignments.</p>
      </Card>
    </>
  );
}
