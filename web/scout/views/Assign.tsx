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

  // Quick assign: a picked name (the brush) goes on each robot tapped; '' is the eraser.
  const [brush, setBrush] = useState<string | null>(null);
  const [lastTap, setLastTap] = useState<{ mi: number; i: number } | null>(null);
  const setSlot = (short: string, i: number, name: string) => save((a) => {
    const r = [...(a[short] ?? ['', '', '', ''])];
    r[i] = name;
    return { ...a, [short]: r };
  });
  const paint = (mi: number, i: number, range: boolean) => {
    if (brush == null) return;
    const cur = board.assign[ms[mi].short]?.[i] ?? '';
    if (range && lastTap && lastTap.i === i && lastTap.mi !== mi) {
      // Shift-tap: the brush goes on every match between the last tap and this one, same position.
      const [a, b] = lastTap.mi < mi ? [lastTap.mi, mi] : [mi, lastTap.mi];
      save((as) => {
        const out = { ...as };
        for (let k = a; k <= b; k++) {
          const r = [...(out[ms[k].short] ?? ['', '', '', ''])];
          r[i] = brush;
          out[ms[k].short] = r;
        }
        return out;
      });
    } else setSlot(ms[mi].short, i, brush && sameName(cur, brush) ? '' : brush);
    setLastTap({ mi, i });
  };
  // A scout on two robots in the same match can't watch both.
  const clashes = new Map<string, string[]>();
  for (const m of ms) {
    const row = (board.assign[m.short] ?? []).filter(Boolean).map((n) => n.toLowerCase());
    const dup = row.filter((n, k) => row.indexOf(n) !== k);
    if (dup.length) clashes.set(m.short, dup);
  }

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
      {canEdit && <ByRobot model={model} names={names} save={save} />}
      <Card className="flush">
        {canEdit && (
          <div className="brushbar pad">
            <span className="muted small">{brush == null ? 'Quick assign: tap a name, then tap robots in the table.' : brush ? <>Tap robots for <b>{brush}</b>. Shift-tap fills down the column. Tap again to unassign.</> : 'Tap a robot to clear it.'}</span>
            <div className="chips pick">
              {names.map((n) => (
                <button key={n} aria-pressed={brush != null && sameName(brush, n)} onClick={() => setBrush(brush != null && sameName(brush, n) ? null : n)}>
                  {n}{counts.get(n.toLowerCase()) ? <small> · {counts.get(n.toLowerCase())}</small> : null}
                </button>
              ))}
              <button className="eraser" aria-pressed={brush === ''} onClick={() => setBrush(brush === '' ? null : '')}>Eraser</button>
              {brush != null && <button className="ghost small" onClick={() => setBrush(null)}>Done</button>}
            </div>
          </div>
        )}
        {clashes.size > 0 && <p className="bad small pad">{clashes.size} match{clashes.size === 1 ? ' has' : 'es have'} a scout on two robots at once (marked in red).</p>}
        <div className="scroll">
          <table className={`rk fieldtbl assign ${brush != null ? 'painting' : ''}`}>
            <thead><tr><th className="l">Match</th><th className="l">Time</th>{SLOT_NAMES.map((s, i) => <th key={s} className={`l ${i < 2 ? 'red' : 'blue'}`}>{s}</th>)}</tr></thead>
            <tbody>
              {ms.map((m, mi) => {
                const row = board.assign[m.short] ?? ['', '', '', ''];
                const clash = clashes.get(m.short);
                return (
                  <tr key={m.key} className={m.played ? 'dim' : ''}>
                    <td className="l"><b className="num">{m.short}</b></td>
                    <td className="l muted num">{clock(m.sched)}</td>
                    {SLOT_NAMES.map((_, i) => {
                      const who = row[i] ?? '';
                      const bad = !!who && !!clash?.some((c) => sameName(c, who));
                      return (
                        <td key={i} className={`l ${bad ? 'clash' : ''}`}>
                          <span className={`tn ${i < 2 ? 'red' : 'blue'}`}>{teamAt(m, i) || '–'}</span>{' '}
                          {canEdit && brush != null ? (
                            <button className={`slotpaint ${who ? 'set' : ''} ${sameName(who, scout) ? 'me' : ''}`} onClick={(e) => paint(mi, i, e.shiftKey)}>{who || 'Nobody'}</button>
                          ) : canEdit ? (
                            <Select className={`slotpick ${sameName(who, scout) ? 'me' : ''}`} value={names.find((n) => sameName(n, who)) ?? ''} onChange={(e) => setSlot(m.short, i, e.target.value)}>
                              <option value="">Nobody</option>
                              {names.map((n) => <option key={n} value={n}>{n}</option>)}
                            </Select>
                          ) : <span className={sameName(who, scout) ? 'me' : 'muted'}>{who || '–'}</span>}
                        </td>
                      );
                    })}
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

/**
 * Give a scout a robot: they get every match that team plays (from the next unplayed one on), at its position.
 * Good for watching a few teams closely, or when scouts sit with one alliance's pits.
 */
function ByRobot({ model, names, save }: { model: Model; names: string[]; save: (f: (a: Record<string, string[]>) => Record<string, string[]>) => void }) {
  const board = useBoard(model.ev.season, model.ev.code);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ms = quals(model);
  const left = ms.filter((m) => !m.played);
  const use = left.length ? left : ms;
  const teams = useMemo(() => {
    const out = new Map<number, { m: MatchRow; slot: number }[]>();
    for (const m of use) for (let i = 0; i < 4; i++) {
      const t = teamAt(m, i);
      if (t) out.set(t, [...(out.get(t) ?? []), { m, slot: i }]);
    }
    return [...out.entries()].sort((a, b) => a[0] - b[0]);
  }, [use]);
  const who = (plays: { m: MatchRow; slot: number }[]) => {
    const got = plays.map(({ m, slot }) => board.assign[m.short]?.[slot] ?? '');
    const set = got.filter(Boolean);
    if (!set.length) return { value: '', note: '' };
    if (set.length === got.length && set.every((n) => sameName(n, set[0]))) return { value: names.find((n) => sameName(n, set[0])) ?? set[0], note: '' };
    return { value: '?', note: `${set.length} of ${got.length} assigned` };
  };
  const give = (plays: { m: MatchRow; slot: number }[], name: string) => save((a) => {
    const out = { ...a };
    for (const { m, slot } of plays) {
      const r = [...(out[m.short] ?? ['', '', '', ''])];
      r[slot] = name;
      out[m.short] = r;
    }
    return out;
  });
  const shown = teams.filter(([n]) => !q.trim() || String(n).includes(q.trim()) || (model.teams.get(n)?.name ?? '').toLowerCase().includes(q.trim().toLowerCase()));
  const covered = teams.filter(([, plays]) => who(plays).value && who(plays).value !== '?').length;
  return (
    <Card>
      <div className="card-head">
        <h2>Assign by robot</h2>
        <p className="muted">{covered} of {teams.length} robots have a scout for all their {left.length ? 'remaining ' : ''}matches</p>
      </div>
      {!open ? (
        <p className="muted small">Pick a scout for a team and they get every match it plays. <button className="link" onClick={() => setOpen(true)}>Assign by robot</button></p>
      ) : (
        <>
          <div className="row">
            <input className="byrobot-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a team" />
            <button className="ghost small" onClick={() => setOpen(false)}>Hide</button>
          </div>
          <ul className="byrobot">
            {shown.map(([n, plays]) => {
              const w = who(plays);
              return (
                <li key={n}>
                  <span className="num"><b>{n}</b></span>
                  <span className="grow muted small">{model.teams.get(n)?.name ?? ''} · {plays.length} match{plays.length === 1 ? '' : 'es'}{w.note ? ` · ${w.note}` : ''}</span>
                  <Select className="slotpick" value={w.value} onChange={(e) => give(plays, e.target.value)}>
                    {w.value === '?' && <option value="?" disabled>Mixed</option>}
                    <option value="">Nobody</option>
                    {names.map((nm) => <option key={nm} value={nm}>{nm}</option>)}
                  </Select>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
}
