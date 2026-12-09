import { useMemo, useState, type FormEvent } from 'react';
import type { Model } from '../lib/model';
import { setScoutName, useScout, type MatchEntry } from '../lib/store';
import {
  changePasscodes, connect, joinTeam, leaveTeam, removeMember, setupTeam, syncConfigured, syncName, useSync, validName, validPass, validTeam,
} from '../lib/sync';
import { sameName, useBoard } from '../lib/board';
import { Card } from '../components/ui';

/** Team access: join with a passcode, set up a team, and (for leads) the main aggregation. */
export function TeamAccess({ model }: { model: Model }) {
  const sync = useSync();
  if (!syncConfigured)
    return (
      <Card>
        <div className="card-head"><h2>Team sync</h2></div>
        <p className="muted">Team sync isn't connected to a Firebase project yet. Follow <b>SYNC-SETUP.md</b> in the project folder (about 5 minutes), then restart the app. QR codes and files below work without it.</p>
      </Card>
    );
  if (sync.status === 'off') return <JoinOrSetup />;
  if (sync.status === 'locked') return <Locked />;
  return (
    <>
      <Card>
        <div className="card-head">
          <h2>Team {sync.team}</h2>
          <SyncBadge />
        </div>
        <NameField />
        {sync.role === 'lead' ? (
          <p>You're a <b>lead</b>. Every scout's entries arrive here automatically, and Rankings, Picklist and Data check include them.</p>
        ) : sync.role === 'scout' ? (
          <p>You're a <b>scout</b>. Each entry you save goes to your team's main aggregation automatically{sync.pending ? `; ${sync.pending} waiting to upload` : ''}. You see only your own entries.</p>
        ) : <p className="muted">Connecting…</p>}
        {sync.error && <p className="bad">{sync.error}</p>}
        <div className="btnrow">
          {sync.status === 'error' && <button className="primary" onClick={() => connect(sync.team)}>Try again</button>}
          <LeaveButton />
        </div>
      </Card>
      {sync.role === 'lead' && <Aggregation model={model} />}
      {sync.role === 'lead' && <Roster model={model} />}
      {sync.role === 'lead' && <ChangePasscodes />}
    </>
  );
}

/** Your name on the team. Leads assign matches to it. */
function NameField() {
  const { scout } = useScout();
  const [v, setV] = useState(scout);
  const save = () => {
    if (!validName(v) || v.trim() === scout) return;
    setScoutName(v.trim());
    syncName(v.trim());
  };
  return (
    <form className="namefield" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label>Signed in as<input value={v} onChange={(e) => setV(e.target.value)} onBlur={save} maxLength={40} /></label>
      {v.trim() !== scout && <button className="ghost small" disabled={!validName(v)}>Save name</button>}
    </form>
  );
}

function PassInput({ label, value, set, auto }: { label: string; value: string; set: (v: string) => void; auto: string }) {
  const [show, setShow] = useState(false);
  return (
    <label className="grow">{label}
      <span className="passrow">
        <input type={show ? 'text' : 'password'} value={value} onChange={(e) => set(e.target.value)} autoComplete={auto} />
        <button type="button" className="ghost small" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
      </span>
    </label>
  );
}

function JoinOrSetup() {
  const { scout } = useScout();
  const [mode, setMode] = useState<'join' | 'setup'>('join');
  const [team, setTeam] = useState('');
  const [pass, setPass] = useState('');
  const [scoutPass, setScoutPass] = useState('');
  const [leadPass, setLeadPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const t = team.trim();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    const r = mode === 'join' ? await joinTeam(t, pass, scout) : await setupTeam(t, scoutPass, leadPass, scout);
    setBusy(false);
    if (!r.ok) setErr(r.error);
  };
  const ready = validTeam(t) && validName(scout) && (mode === 'join' ? pass.length > 0 : validPass(scoutPass) && validPass(leadPass) && scoutPass !== leadPass);
  return (
    <Card>
      <div className="card-head">
        <h2>Team sync</h2>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={mode === 'join'} onClick={() => { setMode('join'); setErr(''); }}>Join a team</button>
          <button role="tab" aria-selected={mode === 'setup'} onClick={() => { setMode('setup'); setErr(''); }}>Set up a new team</button>
        </div>
      </div>
      <p className="muted">
        {mode === 'join'
          ? 'Scouts: enter the scout passcode to send your entries to your team automatically. Leads: enter the lead passcode to see everyone\'s.'
          : 'For the scouting lead, once per team. Pick a team ID and two different passcodes: one for scouts, one for leads.'}
      </p>
      <form className="stackform" onSubmit={submit}>
        <label>Your name<input value={scout} onChange={(e) => setScoutName(e.target.value)} placeholder="e.g. Bob" autoComplete="name" maxLength={40} />
          <span className="muted small">Your account on the team. Leads assign matches to this name, so use the same one on every device.</span></label>
        <label>Team ID<input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="e.g. 12345-kalip" autoCapitalize="none" spellCheck={false} /></label>
        {mode === 'join' ? (
          <PassInput label="Passcode" value={pass} set={setPass} auto="current-password" />
        ) : (
          <div className="row2">
            <PassInput label="Scout passcode" value={scoutPass} set={setScoutPass} auto="new-password" />
            <PassInput label="Lead passcode" value={leadPass} set={setLeadPass} auto="new-password" />
          </div>
        )}
        {mode === 'setup' && <p className="muted small">At least 6 characters each, and different from each other. Team ID: 4–40 letters, digits or dashes. Write the lead passcode down: nobody can recover it.</p>}
        {err && <p className="bad">{err}</p>}
        <div className="btnrow">
          <button className="primary" disabled={!ready || busy}>{busy ? 'Working…' : mode === 'join' ? 'Join team' : 'Create team'}</button>
        </div>
      </form>
    </Card>
  );
}

function Locked() {
  const sync = useSync();
  const { scout } = useScout();
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  return (
    <Card>
      <div className="card-head"><h2>Team {sync.team}</h2><SyncBadge /></div>
      <p>The passcode for this team changed, so syncing stopped. Your entries are safe on this device. Enter the current passcode to continue.</p>
      <form className="stackform" onSubmit={async (e) => { e.preventDefault(); const r = await joinTeam(sync.team, pass, scout); if (!r.ok) setErr(r.error); }}>
        <PassInput label="Current passcode" value={pass} set={setPass} auto="current-password" />
        {err && <p className="bad">{err}</p>}
        <div className="btnrow"><button className="primary" disabled={!pass}>Unlock</button><LeaveButton /></div>
      </form>
    </Card>
  );
}

function LeaveButton() {
  const [ask, setAsk] = useState(false);
  return ask ? (
    <span className="confirm">
      <span className="muted small">Stop syncing on this device? Entries stay here.</span>
      <button className="danger" onClick={() => leaveTeam()}>Leave team</button>
      <button className="ghost small" onClick={() => setAsk(false)}>Cancel</button>
    </span>
  ) : <button className="ghost" onClick={() => setAsk(true)}>Leave team on this device</button>;
}

function ChangePasscodes() {
  const { scout } = useScout();
  const [open, setOpen] = useState(false);
  const [s, setS] = useState('');
  const [l, setL] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Card>
      <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary>Change passcodes</summary>
        <p className="muted">Every device that used the old passcodes stops syncing until it enters a new one. Do this if a passcode leaked.</p>
        <form className="stackform" onSubmit={async (e) => {
          e.preventDefault();
          const r = await changePasscodes(s, l, scout);
          setMsg(r.ok ? { ok: true, text: 'Passcodes changed. Send the new scout passcode to your scouts.' } : { ok: false, text: r.error });
          if (r.ok) { setS(''); setL(''); }
        }}>
          <div className="row2">
            <PassInput label="New scout passcode" value={s} set={setS} auto="new-password" />
            <PassInput label="New lead passcode" value={l} set={setL} auto="new-password" />
          </div>
          {msg && <p className={msg.ok ? 'ok' : 'bad'}>{msg.text}</p>}
          <div className="btnrow"><button className="primary" disabled={!validPass(s) || !validPass(l) || s === l}>Change passcodes</button></div>
        </form>
      </details>
    </Card>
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
        <p className="muted">{sync.received} entries in the cloud for team {sync.team}</p>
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

/** Lead view: everyone who joined, their role, and how many matches they're assigned at this event. */
function Roster({ model }: { model: Model }) {
  const sync = useSync();
  const board = useBoard(model.ev.season, model.ev.code);
  const [ask, setAsk] = useState<string | null>(null);
  const assigned = (name: string) => Object.values(board.assign).reduce((a, row) => a + row.filter((n) => sameName(n, name)).length, 0);
  return (
    <Card>
      <div className="card-head">
        <h2>People</h2>
        <p className="muted">{sync.roster.length} device{sync.roster.length === 1 ? '' : 's'} joined · assign matches under Scout → Assignments</p>
      </div>
      {!sync.roster.length ? <p className="empty">Nobody has joined yet.</p> : (
        <div className="scroll">
          <table className="rk">
            <thead><tr><th className="l">Name</th><th className="l">Role</th><th>Assigned here</th><th className="l">Joined</th><th /></tr></thead>
            <tbody>
              {sync.roster.map((m) => (
                <tr key={m.uid}>
                  <td className="l">{m.name || <span className="muted">No name</span>}{m.me && <span className="muted"> (this device)</span>}</td>
                  <td className="l">{m.role === 'old' ? <span className="bad">Old passcode</span> : m.role === 'lead' ? 'Lead' : 'Scout'}</td>
                  <td>{m.name ? assigned(m.name) : '–'}</td>
                  <td className="l muted">{m.joinedAt ? new Date(m.joinedAt).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '–'}</td>
                  <td>{!m.me && (ask === m.uid ? (
                    <span className="confirm"><button className="danger" onClick={() => { removeMember(m.uid); setAsk(null); }}>Remove</button><button className="ghost small" onClick={() => setAsk(null)}>Keep</button></span>
                  ) : <button className="ghost small" onClick={() => setAsk(m.uid)}>Remove</button>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">Removing a device stops it syncing until it joins again with a passcode. Its entries stay.</p>
    </Card>
  );
}

export function SyncBadge() {
  const s = useSync();
  if (!syncConfigured || s.status === 'off') return null;
  const role = s.role === 'lead' ? 'Lead' : s.role === 'scout' ? 'Scout' : '';
  const text = {
    connecting: 'Connecting…',
    live: s.pending ? `Syncing ${s.pending}…` : 'Synced',
    offline: s.pending ? `Offline · ${s.pending} waiting` : 'Offline · will sync',
    error: 'Sync problem',
    locked: 'Passcode needed',
    off: '',
  }[s.status];
  const tip = s.error || (s.lastSync ? `Team ${s.team} · last synced ${new Date(s.lastSync).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `Team ${s.team}`);
  return <span className={`syncbadge ${s.status}`} data-tip={tip}><i />{role && <b>{role}</b>}{text}</span>;
}

/** Sidebar status: team and sync state, or a nudge to connect. */
export function TeamStatus({ teamHref }: { teamHref: string }) {
  const s = useSync();
  const { scout } = useScout();
  if (!syncConfigured || s.status === 'off')
    return <a className="small link" href={teamHref}>{scout ? `${scout} · ` : ''}Not connected. Set up sync</a>;
  return (
    <>
      <div className="teamline"><b>Team <span className="num">{s.team}</span></b>{scout && <span className="muted"> · {scout}</span>}</div>
      <SyncBadge />
    </>
  );
}
