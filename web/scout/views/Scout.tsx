import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import QrScanner from 'qr-scanner';
import { gameFor, fieldPoints, type Field, type Phase } from '../lib/games';
import type { Model } from '../lib/model';
import {
  chunk, download, entryPoints, fromPayload, importEntries, newId, remove, setScoutName, toPayload, upsert, useScout,
  type Entry, type MatchEntry, type PitEntry,
} from '../lib/store';
import { Card, Empty } from '../components/ui';
import { TeamAccess } from './Team';
import { Assignments, MyMatches, useMyAssignments } from './Assign';
import { syncName, useSync } from '../lib/sync';
import { Select } from '../components/Select';
import { Icon, type IconName } from '@/components/Icon';
import { fieldKeys, useKeys } from '../lib/keys';
import { useDemo } from '../lib/demo';

type Sub = 'match' | 'pit' | 'assign';

export function Scout({ model }: { model: Model }) {
  // ?sub=pit or ?sub=assign (from the Scout button's Pit shortcut) opens that form first
  const [sub, setSub] = useState<Sub>(() => { const q = new URLSearchParams(location.search).get('sub'); return q === 'pit' || q === 'assign' ? q : 'match'; });
  const { scout } = useScout();
  const { roster, me } = useSync();
  // Signed in: scouting as yourself by default; a shared tablet switches to any teammate in one tap.
  useEffect(() => {
    if (me && !roster.some((m) => m.name === scout)) setScoutName(me);
  }, [me, roster, scout]);
  return (
    <>
      <div className="scouthead">
        <div className="seg" role="tablist" aria-label="Scout mode">
          {([['match', 'Match'], ['pit', 'Pit'], ['assign', 'Assignments']] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={sub === k} onClick={() => setSub(k)}>{l}</button>
          ))}
        </div>
          {roster.length ? (
            <label className="inline">Scouting as
              <Select value={scout} onChange={(e) => setScoutName(e.target.value)}>
                {roster.map((m) => <option key={m.userId} value={m.name}>{m.name}{m.name === me ? ' (you)' : ''}</option>)}
              </Select>
            </label>
          ) : (
            <label className="inline">Scout name
              <input value={scout} onChange={(e) => setScoutName(e.target.value)} onBlur={() => syncName(scout)} placeholder="Your name" maxLength={40} />
            </label>
          )}
      </div>
      {sub === 'match' && <MatchForm model={model} />}
      {sub === 'pit' && <PitForm model={model} />}
      {sub === 'assign' && <Assignments model={model} />}
    </>
  );
}

const PHASES: [Phase, string, IconName][] = [['auto', 'Autonomous', 'auto'], ['tele', 'Teleop', 'tele'], ['eg', 'Endgame', 'end']];
/** A keyboard shortcut, printed on the control it presses. Hidden on touch screens (.kb in globals.css). */
const Key = ({ k }: { k?: string }) => (k ? <span className="kb" aria-hidden>{k.toUpperCase()}</span> : null);
const isMac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform);
const SAVE_KEY = isMac ? '⌘↵' : 'Ctrl ↵';
const SLOTS = [['Red', 0], ['Red', 1], ['Blue', 0], ['Blue', 1]] as const;

function blankMatch(model: Model, scout: string): MatchEntry {
  return {
    id: newId(), kind: 'match', season: model.ev.season, event: model.ev.code, match: '', team: 0, alliance: 'Red',
    scout, v: {}, driving: 0, defense: 0, noShow: false, broke: false, minor: 0, major: 0, notes: '', at: 0,
  };
}

function MatchForm({ model }: { model: Model }) {
  const game = gameFor(model.ev.season);
  const { scout, entries } = useScout();
  // ?match=Q12&slot=2 (an assignment from the Scout page) opens the form on that match and robot
  const url = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
  const [slot, setSlot] = useState(() => { const q = Number(url?.get('slot')); return url?.get('slot') && q >= 0 && q < 4 ? q : Number(localStorage.getItem('ftcscout:slot') ?? 0); });
  const [e, setE] = useState<MatchEntry>(() => ({ ...blankMatch(model, scout), ...(url?.get('match') ? { match: url.get('match')! } : {}) }));
  const [saved, setSaved] = useState<MatchEntry | null>(null);
  const quals = model.matches.filter((m) => m.quals || m.red.length);
  const match = quals.find((m) => m.short === e.match);

  // Pick the team from match + slot
  useEffect(() => {
    if (!match) return;
    const [a, i] = SLOTS[slot];
    const team = (a === 'Red' ? match.red : match.blue)[i] ?? 0;
    setE((x) => (x.team === team && x.alliance === a ? x : { ...x, team, alliance: a }));
  }, [match, slot]);

  // Start at this scout's next assigned match; without assignments, the first match not scouted yet.
  const mine = useMyAssignments(model);
  const pick = useCallback((match: string, s: number) => {
    setSlot(s);
    localStorage.setItem('ftcscout:slot', String(s));
    setE((x) => ({ ...x, match }));
  }, []);
  useEffect(() => {
    if (e.match) return;
    const done = new Set(entries.filter((x) => x.kind === 'match' && x.event === model.ev.code).map((x) => `${(x as MatchEntry).match}:${x.team}`));
    const a = mine.find(({ m, slot: s }) => !m.played && !done.has(`${m.short}:${(s < 2 ? m.red[s] : m.blue[s - 2])}`)) ?? mine.find(({ m }) => !m.played);
    if (a) return pick(a.m.short, a.slot);
    const doneM = new Set(entries.filter((x) => x.kind === 'match' && x.event === model.ev.code).map((x) => (x as MatchEntry).match));
    const next = quals.find((m) => !m.played && !doneM.has(m.short)) ?? quals.find((m) => !doneM.has(m.short)) ?? quals[0];
    if (next) setE((x) => ({ ...x, match: next.short }));
  }, [quals, entries, e.match, model.ev.code, mine, pick]);

  const set = (id: string, v: number) => setE((x) => ({ ...x, v: { ...x.v, [id]: Math.max(0, v) } }));
  // Counters add a step to the latest value, so fast taps all count.
  const bump = (id: string, d: number) => setE((x) => ({ ...x, v: { ...x.v, [id]: Math.max(0, (x.v[id] ?? 0) + d) } }));
  const pts = entryPoints(e);

  const submit = () => {
    if (!e.match || !e.team) return;
    const done = { ...e, scout, at: Date.now() };
    upsert(done);
    setSaved(done);
    // Next: this scout's next assignment after this one, else the next match.
    const i = quals.findIndex((m) => m.short === e.match);
    const nextMine = mine.find(({ m }) => quals.indexOf(m) > i);
    if (nextMine) {
      setE({ ...blankMatch(model, scout), match: nextMine.m.short });
      setSlot(nextMine.slot);
    } else setE({ ...blankMatch(model, scout), match: quals[i + 1]?.short ?? '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Keyboard: a key per field (auto, teleop, endgame = the three letter rows), Shift takes one back.
  const keys = fieldKeys(game.fields);
  const notes = useRef<HTMLTextAreaElement>(null);
  const foul = (id: 'minor' | 'major') => (shift: boolean) => setE((x) => ({ ...x, [id]: Math.max(0, x[id] + (shift ? -1 : 1)) }));
  const rate = (id: 'driving' | 'defense', n: number) => () => setE((x) => ({ ...x, [id]: x[id] === n ? 0 : n }));
  useKeys({
    ...Object.fromEntries(game.fields.filter((f) => keys[f.id]).map((f) => [keys[f.id], (shift: boolean) => {
      if (f.kind === 'count') return bump(f.id, shift ? -1 : 1);
      const n = f.kind === 'bool' ? 2 : f.choices!.length;
      setE((x) => ({ ...x, v: { ...x.v, [f.id]: ((x.v[f.id] ?? 0) + (shift ? n - 1 : 1)) % n } }));
    }])),
    ...Object.fromEntries([1, 2, 3, 4, 5].flatMap((n) => [[String(n), rate('driving', n)], [String((n + 5) % 10), rate('defense', n)]])),
    n: () => setE((x) => ({ ...x, noShow: !x.noShow })),
    b: () => setE((x) => ({ ...x, broke: !x.broke })),
    j: foul('minor'), k: foul('major'),
    '/': () => notes.current?.focus(),
    save: submit,
  });

  if (!quals.length) return <Card><Empty>The match schedule isn't posted yet. Pit scouting works now.</Empty></Card>;

  return (
    <>
      {saved && <SavedBanner entry={saved} onClose={() => setSaved(null)} />}
      <MyMatches model={model} onPick={pick} current={e.match} />
      <div className="form">
        <div className="row3">
          <label><span className="lbl">Match</span>
            <Select value={e.match} onChange={(ev) => setE((x) => ({ ...x, match: ev.target.value }))}>
              {quals.map((m) => <option key={m.key} value={m.short}>{m.label}{m.played ? ' (played)' : ''}</option>)}
            </Select>
          </label>
          <label><span className="lbl">Robot position</span>
            <Select value={slot} onChange={(ev) => { setSlot(+ev.target.value); localStorage.setItem('ftcscout:slot', ev.target.value); }}>
              {SLOTS.map(([a, i], k) => <option key={k} value={k}>{a} {i + 1}</option>)}
            </Select>
          </label>
          <div className={`teambadge ${e.alliance.toLowerCase()}`}>
            <span className="lbl">Scouting · {e.alliance} {SLOTS[slot][1] + 1}</span>
            <div><b className="num">{e.team || '–'}</b><small>{model.teams.get(e.team)?.name ?? ''}</small></div>
          </div>
        </div>

        <p className="muted small kbhint">Keyboard: press a key to count one, <span className="kb">⇧</span> + key to take one back.</p>
        {PHASES.map(([ph, title, icon]) => {
          const fs = game.fields.filter((f) => f.phase === ph);
          if (!fs.length) return null;
          return (
            <fieldset key={ph}>
              <legend>{title}<span>{pts[ph]} pts</span></legend>
              <div className="fields">{fs.map((f) => <FieldInput key={f.id} f={f} v={e.v[f.id] ?? 0} set={set} bump={bump} k={keys[f.id]} />)}</div>
            </fieldset>
          );
        })}
        {game.note && <p className="muted small">{game.note}</p>}

        <fieldset>
          <legend>How did they play?</legend>
          <div className="fields">
            <Rating label="Driving" sub="1 = struggled · 5 = smooth" keys="12345" v={e.driving} set={(v) => setE((x) => ({ ...x, driving: v }))} />
            <Rating label="Defense" sub="Only if they played it" keys="67890" v={e.defense} set={(v) => setE((x) => ({ ...x, defense: v }))} />
            <Toggle k="n" label="No-show" on={e.noShow} set={(v) => setE((x) => ({ ...x, noShow: v }))} />
            <Toggle k="b" label="Broke down / died" on={e.broke} set={(v) => setE((x) => ({ ...x, broke: v }))} />
            <Counter k="j" label="Minor fouls" v={e.minor} add={(d) => setE((x) => ({ ...x, minor: Math.max(0, x.minor + d) }))} />
            <Counter k="k" label="Major fouls" v={e.major} add={(d) => setE((x) => ({ ...x, major: Math.max(0, x.major + d) }))} />
          </div>
          <label className="notes-f"><span className="lbl">Notes <Key k="/" /></span>
            <textarea ref={notes} rows={3} value={e.notes} onChange={(ev) => setE((x) => ({ ...x, notes: ev.target.value }))}
              placeholder="What stood out? Strategy, strengths, problems" />
          </label>
        </fieldset>

        <div className="submitbar">
          <span><b className="num">{pts.tot}</b> points from this robot</span>
          <button className="primary" disabled={!e.team || !e.match} onClick={submit}><Icon k="save" size={18} />Save {e.match} · {e.team || '?'}<Key k={SAVE_KEY} /></button>
        </div>
      </div>
    </>
  );
}

function FieldInput({ f, v, set, bump, k }: { f: Field; v: number; k?: string; set: (id: string, v: number) => void; bump: (id: string, d: number) => void }) {
  const tip = f.hint ? `${f.hint}${f.points ? ` · ${f.points} pts` : ''}` : f.points ? `${f.points} pts each` : undefined;
  if (f.kind === 'bool') return <Toggle k={k} label={f.label} on={!!v} set={(b) => set(f.id, b ? 1 : 0)} tip={tip} />;
  if (f.kind === 'choice')
    return (
      <div className="field" data-tip={tip}>
        <span className="cl">{f.label} <Key k={k} /></span>
        <div className="seg">
          {f.choices!.map((c, i) => <button key={c.label} aria-pressed={v === i} onClick={() => set(f.id, i)}>{c.label}{c.points ? ` ${c.points}` : ''}</button>)}
        </div>
      </div>
    );
  return <Counter k={k} label={f.label} v={v} add={(d) => bump(f.id, d)} tip={tip} sub={f.points ? `${fieldPoints(f, v)} pts` : undefined} />;
}

function Counter({ label, v, add, tip, sub, k }: { k?: string; label: string; v: number; add: (d: number) => void; tip?: string; sub?: string }) {
  return (
    <div className="field counter" data-tip={tip}>
      <span className="cl">{label} <Key k={k} />{sub && <small>{sub}</small>}</span>
      <div className="ctr">
        <button aria-label={`Less ${label}`} onClick={() => add(-1)}>−</button>
        <b>{v}</b>
        <button aria-label={`More ${label}`} className="plus" onClick={() => add(1)}>+</button>
      </div>
    </div>
  );
}

function Toggle({ label, on, set, tip, k }: { k?: string; label: string; on: boolean; set: (v: boolean) => void; tip?: string }) {
  return (
    <div className="field toggle" role="group" aria-label={label} data-tip={tip}>
      <span className="cl">{label} <Key k={k} /></span>
      <div className="yn">
        <button aria-pressed={on} onClick={() => set(true)}>Yes</button>
        <button aria-pressed={!on} onClick={() => set(false)}>No</button>
      </div>
    </div>
  );
}

function Rating({ label, sub, v, set, keys }: { label: string; sub?: string; keys: string; v: number; set: (v: number) => void }) {
  return (
    <div className="field">
      <span className="cl">{label}{sub && <small>{sub}</small>}</span>
      <div className="rate">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} aria-pressed={v === n} onClick={() => set(v === n ? 0 : n)}>{n}<Key k={keys[n - 1]} /></button>)}
      </div>
    </div>
  );
}

// After a save: the entry goes to the team by itself (team sync), so no QR code is needed. The banner says
// whether it has arrived. A QR code is still there behind a button, for a venue with no internet at all.
function SavedBanner({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { status, pending } = useSync();
  const demo = useDemo();
  const [qr, setQr] = useState(false);
  const note =
    demo ? { cls: 'muted', text: 'Practice save: it stays on this device and never goes to your team.' }
    : status === 'live' && pending === 0 ? { cls: 'ok', text: 'Sent to your team. Your lead scout already has it.' }
    : status === 'live' || status === 'connecting' ? { cls: 'muted', text: 'Sending to your team…' }
    : status === 'offline' ? { cls: 'muted', text: "No internet right now. It's saved on this device and sends by itself when you're back online." }
    : status === 'off' ? { cls: 'muted', text: 'Saved on this device.' }
    : { cls: 'muted', text: "Saved on this device. It couldn't reach your team yet; it keeps trying." };
  return (
    <Card className="saved">
      <div className="card-head">
        <div><h3>Saved {entry.kind === 'match' ? (entry as MatchEntry).match : 'pit report'} · {entry.team}</h3>
          <p className={note.cls}>{note.text}</p></div>
        <button className="ghost" onClick={onClose}>Done</button>
      </div>
      {demo ? null : qr ? <QR text={toPayload([entry])} />
        : <button className="linkbtn small" onClick={() => setQr(true)}>No internet at the venue? Show a QR code instead</button>}
    </Card>
  );
}

function QR({ text }: { text: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(text, { errorCorrectionLevel: 'L', margin: 1, width: 360 }).then(setSrc, () => setSrc(''));
  }, [text]);
  return src ? <img className="qr" src={src} alt="QR code with scouting data" /> : <p className="muted">Too much data for one code.</p>;
}

function PitForm({ model }: { model: Model }) {
  const game = gameFor(model.ev.season);
  const { entries, scout } = useScout();
  const teams = [...model.rows].sort((a, b) => a.num - b.num);
  const pitted = new Set(entries.filter((x) => x.kind === 'pit' && x.event === model.ev.code).map((x) => x.team));
  const blank = (team: number): PitEntry => {
    const old = entries.filter((x): x is PitEntry => x.kind === 'pit' && x.event === model.ev.code && x.team === team)
      .sort((a, b) => b.at - a.at)[0];
    return old ? { ...old } : {
      id: newId(), kind: 'pit', season: model.ev.season, event: model.ev.code, team, scout,
      drive: '', caps: [], autos: '', cycle: null, best: '', notes: '', at: 0,
    };
  };
  const [p, setP] = useState<PitEntry>(() => blank(teams.find((t) => !pitted.has(t.num))?.num ?? teams[0]?.num ?? 0));
  const [saved, setSaved] = useState<PitEntry | null>(null);
  const toggle = (c: string) => setP((x) => ({ ...x, caps: x.caps.includes(c) ? x.caps.filter((y) => y !== c) : [...x.caps, c] }));
  const save = () => {
    if (!p.team) return;
    const d = { ...p, scout, at: Date.now() };
    upsert(d); setSaved(d); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const DRIVES = ['Mecanum', 'Tank', 'Swerve', 'Other'];
  const CAP_KEYS = 'qwertyuiop';
  const notes = useRef<HTMLTextAreaElement>(null);
  useKeys({
    ...Object.fromEntries(DRIVES.map((d, i) => [String(i + 1), () => setP((x) => ({ ...x, drive: d }))])),
    ...Object.fromEntries(game.capabilities.slice(0, CAP_KEYS.length).map((c, i) => [CAP_KEYS[i], () => toggle(c)])),
    '/': () => notes.current?.focus(),
    save,
  });
  if (!teams.length) return <Card><Empty>No teams are listed for this event yet.</Empty></Card>;
  return (
    <>
      {saved && <SavedBanner entry={saved} onClose={() => setSaved(null)} />}
      <div className="form">
        <div className="tile pitprog">
          <div><span><b className="num">{pitted.size}</b> of <b className="num">{teams.length}</b> teams pit-scouted</span><span className="num">{Math.round((pitted.size / teams.length) * 100)}%</span></div>
          <i><u style={{ width: `${(pitted.size / teams.length) * 100}%` }} /></i>
        </div>
        <label><span className="lbl">Team</span>
          <Select value={p.team} onChange={(e) => setP(blank(+e.target.value))}>
            {teams.map((t) => <option key={t.num} value={t.num}>{pitted.has(t.num) ? '✓ ' : ''}{t.num} {t.name}</option>)}
          </Select>
        </label>
        <div className="field">
          <span className="lbl">Drivetrain</span>
          <div className="seg">
            {DRIVES.map((d, i) => <button key={d} aria-pressed={p.drive === d} onClick={() => setP((x) => ({ ...x, drive: d }))}>{d}<Key k={String(i + 1)} /></button>)}
          </div>
        </div>
        <div className="field">
          <span className="lbl">What can it do?</span>
          <div className="chips pick">{game.capabilities.map((c, i) => <button key={c} aria-pressed={p.caps.includes(c)} onClick={() => toggle(c)}>{c}<Key k={CAP_KEYS[i]} /></button>)}</div>
        </div>
        <label><span className="lbl">Auto routines</span><input value={p.autos} onChange={(e) => setP((x) => ({ ...x, autos: e.target.value }))} placeholder="Which autos, from which side, how many points" /></label>
        <label className="cyc"><span className="lbl">Cycle time (seconds)</span><input type="number" inputMode="numeric" min={0} value={p.cycle ?? ''} onChange={(e) => setP((x) => ({ ...x, cycle: e.target.value === '' ? null : +e.target.value }))} /></label>
        <label><span className="lbl">What's the best part of your robot?</span><input value={p.best ?? ''} onChange={(e) => setP((x) => ({ ...x, best: e.target.value }))} placeholder="Ask the team: what are they proudest of?" maxLength={200} /></label>
        <label><span className="lbl">Notes <Key k="/" /></span><textarea ref={notes} rows={3} value={p.notes} onChange={(e) => setP((x) => ({ ...x, notes: e.target.value }))} placeholder="Strengths, worries, what they want in a partner" /></label>
        <div className="submitbar">
          <span>{model.teams.get(p.team)?.name}</span>
          <button className="primary" onClick={save}><Icon k="save" size={18} />Save pit report · {p.team}<Key k={SAVE_KEY} /></button>
        </div>
      </div>
    </>
  );
}

/** Team page: sync access, QR sharing, backups and this device's entries. */
export function Sync({ model }: { model: Model }) {
  const { entries } = useScout();
  const mine = useMemo(() => entries.filter((e) => e.event === model.ev.code && e.season === model.ev.season).sort((a, b) => b.at - a.at), [entries, model]);
  const [page, setPage] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const pages = useMemo(() => chunk(mine), [mine]);
  const onScan = useCallback((n: number) => setMsg(n ? `Added ${n} new entr${n > 1 ? 'ies' : 'y'}.` : 'Already had everything in that code.'), []);

  const csv = () => {
    const ms = mine.filter((e): e is MatchEntry => e.kind === 'match');
    const g = gameFor(model.ev.season);
    const head = ['match', 'team', 'alliance', 'scout', ...g.fields.map((f) => f.id), 'auto_pts', 'teleop_pts', 'endgame_pts', 'total_pts', 'driving', 'defense', 'no_show', 'broke', 'minor', 'major', 'notes'];
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const lines = ms.map((e) => {
      const p = entryPoints(e);
      return [e.match, e.team, e.alliance, q(e.scout), ...g.fields.map((f) => e.v[f.id] ?? 0), p.auto, p.tele, p.eg, p.tot, e.driving, e.defense, +e.noShow, +e.broke, e.minor, e.major, q(e.notes)].join(',');
    });
    download(`${model.ev.code}-scouting.csv`, [head.join(','), ...lines].join('\n'), 'text/csv');
  };

  return (
    <>
      <div className="synccols">
      <TeamAccess model={model} />
      <Card className="shareoff">
        <div className="card-head"><h2>Share without internet</h2><p className="muted"><b className="num">{mine.length}</b> entries for this event on this device</p></div>
        <p className="muted small">You don't need this when you're online: everything you save goes to your team by itself. Use QR codes or a file only at a venue with no internet.</p>
        <div className="btnrow shareacts">
          <button className="primary" disabled={!mine.length} onClick={() => setPage(0)}><Icon k="qr" size={18} />Show QR codes ({pages.length})</button>
          <Scanner onScan={onScan} />
          <button className="ghost" disabled={!mine.length} onClick={() => download(`${model.ev.code}-scouting.json`, JSON.stringify(mine), 'application/json')}><Icon k="down" size={18} />Download backup (.json)</button>
          <label className="ghost filebtn"><Icon k="up" size={18} />Import file
            <input type="file" accept=".json,application/json" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try { const n = importEntries(JSON.parse(await f.text())); setMsg(`Imported ${n} entries.`); } catch { setMsg("That file isn't a scouting backup."); }
              e.target.value = '';
            }} />
          </label>
          <button className="ghost" disabled={!mine.some((e) => e.kind === 'match')} onClick={csv}><Icon k="down" size={18} />Export CSV</button>
        </div>
        {msg && <p className="ok">{msg}</p>}
        {page != null && pages[page] && (
          <div className="qrpage">
            <p>Code {page + 1} of {pages.length} · {pages[page].length} entries. Scan each one on the lead scout's device.</p>
            <QR text={toPayload(pages[page])} />
            <div className="btnrow">
              <button className="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
              <button className="ghost" disabled={page >= pages.length - 1} onClick={() => setPage(page + 1)}>Next</button>
              <button className="ghost" onClick={() => setPage(null)}>Close</button>
            </div>
          </div>
        )}
      </Card>
      </div>
      <Card className="flush">
        <div className="card-head pad"><h2>Entries</h2><p className="muted">On this device · newest first</p></div>
        {!mine.length ? <Empty>No scouting saved for this event yet.</Empty> : (
          <div className="scroll">
            <table className="rk fieldtbl">
              <thead><tr><th className="l">Type</th><th>Team</th><th className="l">Match</th><th className="l">Scout</th><th>Points</th><th className="l">Saved</th><th /></tr></thead>
              <tbody>
                {mine.map((e) => (
                  <tr key={e.id}>
                    <td className="l"><span className="pill">{e.kind === 'match' ? 'Match' : 'Pit'}</span></td>
                    <td>{e.team}</td>
                    <td className="l">{e.kind === 'match' ? (e as MatchEntry).match : '–'}</td>
                    <td className="l">{e.scout || '–'}</td>
                    <td>{e.kind === 'match' ? entryPoints(e as MatchEntry).tot : '–'}</td>
                    <td className="l muted">{new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</td>
                    <td><DeleteBtn onYes={() => remove(e.id)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

function DeleteBtn({ onYes }: { onYes: () => void }) {
  const [ask, setAsk] = useState(false);
  return ask ? (
    <span className="confirm"><button className="danger" onClick={onYes}>Delete</button><button className="ghost" onClick={() => setAsk(false)}>Keep</button></span>
  ) : <button className="ghost small" onClick={() => setAsk(true)}>Delete</button>;
}

function Scanner({ onScan }: { onScan: (added: number) => void }) {
  const [on, setOn] = useState(false);
  const [err, setErr] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!on || !video.current) return;
    const s = new QrScanner(video.current, (r) => {
      if (seen.current.has(r.data)) return;
      seen.current.add(r.data);
      const list = fromPayload(r.data);
      if (list) onScan(importEntries(list));
    }, { highlightScanRegion: true, maxScansPerSecond: 8, returnDetailedScanResult: true });
    s.start().catch(() => setErr('Camera blocked. Allow camera access, and open the app over https or on localhost.'));
    return () => { s.stop(); s.destroy(); };
  }, [on, onScan]);
  return (
    <>
      <button className="ghost" onClick={() => { setErr(''); setOn(!on); }}><Icon k="scan" size={18} />{on ? 'Stop scanning' : 'Scan codes'}</button>
      {on && (
        <div className="scanner">
          <video ref={video} muted playsInline />
          {err ? <p className="bad">{err}</p> : <p className="muted">Point the camera at a scout's code. Keep scanning; each new code is added.</p>}
        </div>
      )}
    </>
  );
}
