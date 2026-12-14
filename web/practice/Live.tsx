'use client';
// Live practice run (spec 013, US1/US4/US5): start screen → 3-2-1 → tap MADE/MISSED/TIP → Stop saves one entry.
// Ported from the round-3 drafts. The clock is timestamps (never counts frames), so pausing, a backgrounded tab or
// a slow phone can't drift it; the match track is re-seeked to the clock on every resume.
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { Scramble } from '@/components/ascii/Loader';
import { FLOWER_UNLOCK } from '@/lib/game';
import { AUTO_END, LEAD, MATCH_END, TELEOP_START, TIMING, derive, drivers, dropShot, f1, fmt, stats, streak, type RunType, type Tap } from '@/scout/lib/practice';
import { PRACTICE_EVENT, newId, upsert, useScout, type PracticeEntry } from '@/scout/lib/store';
import * as audio from './audio';
import { Drivers, I, Seg, SpaceHero, Volt, reduced } from './bits';
import { ShotTimeline } from './Charts';
import { useTeamSync } from './useTeamSync';

const ENDGAME = MATCH_END - 20;
type Session = PracticeEntry['session'];
type Kind = Tap[1];

const vt = (f: () => void) => {
  const d = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (d.startViewTransition && !reduced()) d.startViewTransition(() => flushSync(f));
  else f();
};

export function Live() {
  useTeamSync();
  const { entries, scout } = useScout();
  const practice = useMemo(() => entries.filter((e): e is PracticeEntry => e.kind === 'practice'), [entries]);
  const known = useMemo(() => drivers(practice), [practice]);
  const nextName = () => `Run ${practice.length + 1}`;

  const [name, setName] = useState(nextName);
  const [type, setType] = useState<RunType>('full');
  const [session, setSession] = useState<Session>('practice');
  const [driver, setDriver] = useState(() => known[0] ?? '');
  const [volt, setVolt] = useState<number | null>(null);
  const [state, setState] = useState<'pre' | 'run' | 'done'>('pre');
  const [taps, setTaps] = useState<Tap[]>([]);
  const [menu, setMenu] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [toast, setToast] = useState<number | null>(null);
  const [saved, setSaved] = useState<PracticeEntry | null>(null);
  const [muted, setMuted] = useState(audio.isMuted);
  const [, bump] = useReducer((x: number) => x + 1, 0);

  const clk = useRef({ t0: 0, base: 0, paused: null as number | null, pausedMs: 0, started: 0 });
  const root = useRef<HTMLDivElement>(null);
  const timed = type !== 'free';
  const startAt = TIMING[type].start, endAt = TIMING[type].end ?? Infinity;

  const T = useCallback(() => {
    if (state === 'pre') return startAt;
    const c = clk.current, p = c.paused ?? performance.now();
    return c.base + (p - c.t0 - c.pausedMs) / 1000;
  }, [state, startAt]);
  const countdown = (t: number) => (state === 'run' && timed && t < startAt ? Math.ceil(startAt - t) : 0);

  const t = T(), d = derive(taps, t, true), cd = countdown(t), paused = clk.current.paused != null;

  // ---- actions ----
  const start = () => vt(() => {
    const c = clk.current;
    c.base = startAt - (timed ? LEAD : 0); c.t0 = performance.now(); c.paused = null; c.pausedMs = 0; c.started = Date.now();
    setTaps([]); setSaved(null); setToast(null); setMenu(false); setState('run');
    if (timed) audio.playAt(c.base);
    audio.keepAwake(true);
  });

  const togglePause = () => {
    const c = clk.current;
    if (c.paused == null) { c.paused = performance.now(); audio.pause(); }
    else { c.pausedMs += performance.now() - c.paused; c.paused = null; if (timed) audio.playAt(T()); }
    bump();
  };

  const finish = (save: boolean) => vt(() => {
    const c = clk.current, now = T();
    c.paused ??= performance.now();
    if (now >= endAt) audio.pauseAfter(1800); else audio.pause();
    audio.keepAwake(false);
    setMenu(false); setConfirm(false); setToast(null);
    if (!save || (timed && now < startAt && !taps.length)) { setState('pre'); setTaps([]); return; }
    const e: PracticeEntry = {
      id: newId(), kind: 'practice', season: 2026, event: PRACTICE_EVENT, team: 0, name: name.trim() || nextName(), type, session,
      driver, volt, scout, started: c.started, dur: Math.round(Math.max(0, Math.min(now, endAt) - startAt) * 10) / 10, taps, at: Date.now(),
    };
    upsert(e);
    setSaved(e); setState('done');
  });

  const reset = () => vt(() => { setName(`Run ${practice.length + 1}`); setTaps([]); setState('pre'); });

  const fx = useRef<{ k: Kind; x?: number; y?: number } | null>(null);
  const tap = (k: Kind, e?: { clientX: number; clientY: number }) => {
    const now = T();
    if (state !== 'run' || clk.current.paused != null || countdown(now)) return;
    if (k === 'e' && !derive(taps, now, true).open) return;
    const next: Tap[] = [...taps, [Math.round(now * 100) / 100, k]];
    const before = derive(taps).T.length, after = derive(next).T;
    setTaps(next);
    navigator.vibrate?.(10);
    fx.current = { k, x: e?.clientX, y: e?.clientY };
    if (after.length > before) { fx.current.k = 't'; if (after[after.length - 1].auto) setToast(after.length); }
  };
  const undo = () => { setTaps((x) => x.slice(0, -1)); setToast(null); };
  const delShot = () => { setTaps(dropShot); setToast(null); };
  const undoTip = () => { tap('u'); setToast(null); };
  const toggleSound = () => { const m = !muted; audio.setMuted(m); setMuted(m); if (!m && state === 'run' && !paused && timed) audio.playAt(T()); };

  // ---- clock: re-render only when what's on screen changes; auto-stop at the buzzer ----
  const keyRef = useRef('');
  const finishRef = useRef(finish); finishRef.current = finish;
  useEffect(() => {
    if (state !== 'run') return;
    let raf = 0;
    const loop = () => {
      const now = T();
      if (now >= endAt + 0.4) { finishRef.current(true); return; }
      const p = phase(type, now, countdown(now));
      const key = `${p.tm}|${p.warn}|${countdown(now)}`;
      if (key !== keyRef.current) { keyRef.current = key; bump(); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  });
  useEffect(() => { if (toast == null) return; const id = setTimeout(() => setToast(null), 2600); return () => clearTimeout(id); }, [toast]);
  useEffect(() => () => { audio.pause(); audio.keepAwake(false); }, []);

  // ---- keyboard (laptop) ----
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (state !== 'run' || (e.target as HTMLElement).closest('input, textarea, [contenteditable=true]')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { setMenu(false); return; }
    if ((e.metaKey || e.ctrlKey) && k === 'z') { e.preventDefault(); undo(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Left hand calls shots (Space made, X missed; arrows also work), right hand closes the volley (Enter) or fixes it (Delete).
    const a = ({ ' ': 'm', arrowup: 'm', x: 'x', arrowdown: 'x', enter: 'e', backspace: 'del', delete: 'del', t: 't', p: 'pause' } as Record<string, Kind | 'del' | 'pause'>)[k];
    if (!a || (e.repeat && a !== 'del')) return;
    e.preventDefault();
    if (a === 'del') delShot(); else if (a === 'pause') togglePause(); else tap(a);
  };
  useEffect(() => { const h = (e: KeyboardEvent) => keys.current(e); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);

  // ---- effects after a tap: ball flies into the volley card, miss shakes, a tip flashes the hive bar ----
  useEffect(() => {
    const f = fx.current; fx.current = null;
    const el = root.current;
    if (!f || !el || reduced()) return;
    if (f.k === 'm' && f.x != null && f.y != null) {
      const tgt = el.querySelector<HTMLElement>('.balls i:last-child');
      if (tgt) {
        const r = tgt.getBoundingClientRect(), dot = document.createElement('i');
        dot.className = 'pr-fly'; dot.style.left = `${f.x - 8}px`; dot.style.top = `${f.y - 8}px`;
        document.body.append(dot); tgt.style.opacity = '0';
        const dx = r.left - f.x + 8, dy = r.top - f.y + 8;
        dot.animate([{ transform: 'translate(0,0) scale(1.4)' }, { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 40}px) scale(1.1)` }, { transform: `translate(${dx}px,${dy}px) scale(1)` }],
          { duration: 340, easing: 'cubic-bezier(.3,.7,.4,1)' }).onfinish = () => { dot.remove(); tgt.style.opacity = ''; };
      }
    }
    if (f.k === 'x') el.querySelector('.pad.ms')?.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }], 280);
    if (f.k === 't') {
      const h = el.querySelector<HTMLElement>('.hive');
      if (!h) return;
      h.classList.remove('flash'); void h.offsetWidth; h.classList.add('flash');
      const r = h.getBoundingClientRect();
      for (let i = 0; i < 16; i++) {
        const sp = document.createElement('span');
        sp.className = 'pr-spark'; sp.textContent = '*+·°*'[i % 5];
        sp.style.left = `${r.left + r.width * (0.15 + 0.7 * Math.random())}px`; sp.style.top = `${r.top + 4}px`;
        document.body.append(sp);
        const a = -Math.PI * Math.random(), v = 40 + Math.random() * 70;
        sp.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * v}px,${Math.sin(a) * v}px)`, opacity: 0 }],
          { duration: 650 + Math.random() * 300, easing: 'cubic-bezier(.2,.8,.3,1)' }).onfinish = () => sp.remove();
      }
    }
  }, [taps]);

  // ---- pieces ----
  const sessionSeg = <Seg label="Session" value={session} onChange={setSession} opts={[['practice', 'Practice'], ['scrim', 'Scrim']]} />;
  const driverPick = <Drivers list={known} value={driver} onChange={setDriver} />;
  const sub = [TIMING[type].label, session === 'scrim' ? 'Scrim' : 'Practice', driver, volt ? `${volt} V` : ''].filter(Boolean).join(' · ');
  const padBtn = (k: 'm' | 'x') => ({
    onPointerDown: (e: PointerEvent) => { if (e.button === 0) tap(k, e); },
    onClick: (e: MouseEvent) => { if (e.detail === 0) tap(k); }, // keyboard activation; pointers act on press
  });

  if (state === 'pre') {
    return (
      <div className="pr-pre" ref={root}>
        <div className="pre-hd">
          <Link href="/practice" className="back">← All practice runs</Link>
        </div>
        <div className="pre">
          <div className="hero">
            <SpaceHero clock={TIMING[type].end == null ? '0:00' : TIMING[type].len}
              span={TIMING[type].end == null ? null : [TIMING[type].start, TIMING[type].end]} />
            <label className="ttl">
              <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Run name" maxLength={40}
                style={{ width: `${Math.max(5, name.length) + 1}ch` }} onFocus={(e) => e.currentTarget.select()} />
              <span aria-hidden className="pen">{I.pen}</span>
            </label>
          </div>
          <div className="form">
            <div><p className="fl">Match</p>
              <Seg label="Match type" value={type} onChange={setType} opts={(Object.keys(TIMING) as RunType[]).map((k) => [k, TIMING[k].label, TIMING[k].len])} /></div>
            <div className="two">
              <div><p className="fl">Session</p>{sessionSeg}</div>
              <div><p className="fl">Battery (optional)</p><Volt value={volt} onChange={setVolt} /></div>
            </div>
            <div><p className="fl">Driver</p>{driverPick}</div>
            <button type="button" className="pad mk" style={{ minHeight: 76, viewTransitionName: 'pr-pad' }} onClick={start}>Start</button>
            <p className="note">{timed ? `3 · 2 · 1, then ${type === 'tele' ? 'teleop' : type === 'auto' ? 'auto (30 s)' : 'auto'}. Pause any time.` : 'Stopwatch, no sounds. Press Stop when done.'}</p>
          </div>
        </div>
      </div>
    );
  }

  if (state === 'done' && saved) {
    const s = stats(derive(saved.taps), startAt);
    return (
      <div className="pr-live" ref={root}>
        <div className="done">
          <h2><Scramble text="Run saved" ms={600} /></h2>
          <div className="meta">
            <span className="chip">{saved.name}</span><span className="chip">{TIMING[saved.type].label}</span>
            <span className="chip">{saved.session === 'scrim' ? 'Scrim' : 'Practice'}</span>
            {saved.driver && <span className="chip">{saved.driver}</span>}
            {saved.volt != null && <span className="chip pn">{saved.volt} V</span>}
            <span className="chip pn">{fmt(saved.dur)}</span>
          </div>
          <div className="kp">
            <div><b>{s.vols}</b><span>volleys ({s.short} short)</span></div>
            <div><b>{s.tips}</b><span>tips</span></div>
            <div><b>{f1(s.med)}</b><span>median volley time</span></div>
            <div><b>{s.acc == null ? '–' : `${Math.round(s.acc * 100)}%`}</b><span>accuracy {s.made}/{s.shot}</span></div>
          </div>
          <div className="row">
            <Link className="btn" href={`/practice/${saved.id}`}>See breakdown</Link>
            <button type="button" className="btn pri" style={{ viewTransitionName: 'pr-pad' }} onClick={reset}>Next run</button>
          </div>
          <p className="note">Saved on this device and synced to your team when online.</p>
        </div>
      </div>
    );
  }

  const p = phase(type, t, cd), k = streak(d), v = d.open ?? d.V[d.V.length - 1];
  const head = (
    <>
      <div className="top">
        <button type="button" className="btn sm ic" aria-label="Run menu" aria-expanded={menu} onClick={() => { setMenu(!menu); setConfirm(false); }}>{I.dots}</button>
        <div className="t"><b>{name || nextName()}</b><span>{sub}</span></div>
        <button type="button" className="btn sm" onClick={togglePause}>{paused ? 'Resume' : 'Pause'}<kbd className="desk-only">P</kbd></button>
        <button type="button" className="btn sm" onClick={() => finish(true)}>Stop</button>
      </div>
      <div className="clock">
        <div className="lf"><span className={`ph ${paused ? 'tr' : p.c}`}>{paused ? 'PAUSED' : p.l}</span>{k >= 2 && <span className="streak">on pace ×{k}</span>}</div>
        <b className={`tm pn ${p.warn && !paused ? 'warn' : ''}`} role="timer">{p.tm}</b>
      </div>
    </>
  );
  const pad = (
    <>
      <div className="vol">
        <div>
          <div className="k">{d.open ? `Volley ${d.V.length} · open` : v ? 'Last volley' : 'Call each ball, then end the volley'}</div>
          <div className="balls">{v?.seq.map((m, i) => <i key={i} className={m ? 'm' : 'x'} />)}</div>
        </div>
        <b className="big pn">{v?.made ?? 0}<i>/{v?.shot ?? 0}</i></b>
        <button type="button" className="btn sm end" disabled={!d.open} onClick={() => tap('e')}>End volley<kbd className="desk-only">Enter</kbd></button>
      </div>
      <div className="pads">
        <button type="button" className="pad mk" style={{ viewTransitionName: 'pr-pad' }} {...padBtn('m')}>MADE<kbd className="desk-only">Space</kbd></button>
        <button type="button" className="pad ms" {...padBtn('x')}><span className="x">✕</span> MISSED<kbd className="desk-only">X</kbd></button>
      </div>
      <div className="hive">
        <span className="l pn">{d.cnt}/8 to tip {d.T.length + 1}</span>
        <div className="segs" aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i} className={i < d.cnt ? 'on' : ''} />)}</div>
        <button type="button" className="btn sm" onPointerDown={(e) => { if (e.button === 0) tap('t'); }} onClick={(e) => { if (e.detail === 0) tap('t'); }}>TIP<kbd className="desk-only">T</kbd></button>
      </div>
    </>
  );
  const chips = d.V.slice(-3).reverse().map((x, j) => {
    const i = d.V.length - 1 - j, nx = d.V[i + 1];
    return <span key={i} className={`chip pn ${x.short ? 's' : ''}`}>{x.made}/{x.shot} · {nx ? f1(nx.t - x.t) : 'now'}</span>;
  });
  const rows = d.V.slice(-6).reverse().map((x, j) => {
    const i = d.V.length - 1 - j, nx = d.V[i + 1];
    return <tr key={i}><td className="pn">{i + 1}</td><td className="pn">{fmt(x.t)}</td><td className="pn">{x.made}/{x.shot}</td><td className="pn">{nx ? f1(nx.t - x.t) : '–'}</td></tr>;
  });

  return (
    <div className="pr-live" ref={root}>
      <div className="dl">
        <div className="lft">
          {head}
          {pad}
          <div className="row phone-only" style={{ alignItems: 'center', flex: 'none' }}>
            <div className="chips" style={{ flex: 3 }}>{chips.length ? chips : <span className="chip">no volleys yet</span>}</div>
            <button type="button" className="btn sm" style={{ flex: 1 }} onClick={undo} aria-label="Undo last tap">{I.undo}</button>
          </div>
          <div className="row desk-only" style={{ flex: 'none' }}>
            <button type="button" className="btn sm" style={{ flex: 1 }} onClick={delShot}>Delete last shot <kbd>Delete</kbd></button>
            <button type="button" className="btn sm" style={{ flex: 1 }} onClick={undo}>{I.undo} Undo <kbd>⌘Z</kbd></button>
          </div>
        </div>
        <div className="rgt">
          <ShotTimeline d={d} from={startAt} span={timed ? endAt : Math.max(60, t + 15)} timed={timed} live={Math.max(startAt, t)} height={220} />
          <table className="vt">
            <thead><tr><th>Volley</th><th>Time</th><th>Made/shot</th><th>To next</th></tr></thead>
            <tbody>{rows.length ? rows : <tr><td colSpan={4} style={{ textAlign: 'left', color: 'var(--lab)' }}>Volleys show up here as you end them with Enter.</td></tr>}</tbody>
          </table>
          <div className="keys"><span><kbd>Space</kbd><kbd>↑</kbd>made</span><span><kbd>X</kbd><kbd>↓</kbd>missed</span><span><kbd>Enter</kbd>end volley</span><span><kbd>Delete</kbd>last shot</span><span><kbd>⌘Z</kbd>undo</span><span><kbd>T</kbd>tip</span><span><kbd>P</kbd>pause</span></div>
        </div>
      </div>

      {cd > 0 && (
        <div className="cd" aria-live="assertive">
          <div className="cdr" key={cd}>
            <svg viewBox="0 0 220 220"><circle className="tr2" cx="110" cy="110" r="105" /><circle className="pg" cx="110" cy="110" r="105" /></svg>
            <b className="pn">{cd}</b>
          </div>
          <span>{type === 'tele' ? 'Teleop' : 'Auto'} starts</span>
        </div>
      )}
      {toast != null && (
        <div className="toast" role="status"><span>Tip {toast} logged · 8 made</span><button type="button" onClick={undoTip}>Undo tip</button></div>
      )}
      {menu && (
        <>
          <div className="scrim" onClick={() => setMenu(false)} />
          <div className="sheet" role="dialog" aria-label="Run menu">
            <div className="grab" />
            <div className="msec" style={{ borderTop: 0, paddingTop: 4 }}>
              <p className="fl">Name</p>
              <label className="field">{I.pen}<input value={name} onChange={(e) => setName(e.target.value)} aria-label="Run name" maxLength={40} style={{ fontFamily: 'var(--font-sans)' }} /></label>
            </div>
            <button type="button" className="mi" onClick={undo} disabled={!taps.length}>
              {I.undo}<span className="tx">Undo last tap<small>{taps.length ? `${taps.length} taps this run` : 'Nothing to undo yet'}</small></span><kbd>⌘Z</kbd>
            </button>
            <button type="button" className="mi" onClick={toggleSound}>
              {muted ? I.mute : I.snd}<span className="tx">Match sounds<small>{muted ? 'Off' : 'On'}{timed ? '' : ' · Free runs have none'}</small></span>
            </button>
            <div className="msec"><p className="fl">Session</p>{sessionSeg}</div>
            <div className="msec"><p className="fl">Driver</p>{driverPick}</div>
            <div className="msec"><p className="fl">Battery at start</p><Volt value={volt} onChange={setVolt} /></div>
            <div className="msec" style={{ paddingBottom: 0 }}>
              {confirm ? (
                <div className="confirm">
                  <span>Discard {name} and its {taps.length} taps?</span>
                  <button type="button" className="btn sm" onClick={() => setConfirm(false)}>Keep</button>
                  <button type="button" className="btn sm dz" onClick={() => finish(false)}>Discard</button>
                </div>
              ) : (
                <button type="button" className="mi dz" onClick={() => setConfirm(true)}>{I.bin}<span className="tx">Discard run<small style={{ color: 'var(--lab)' }}>Asks once more</small></span></button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** What the clock shows: phase label, time left (or elapsed for free runs) and the last-seconds warning. */
function phase(type: RunType, t: number, cd: number): { l: string; c: string; tm: string; warn: boolean } {
  if (type === 'free') return { l: 'FREE RUN', c: '', tm: fmt(t), warn: false };
  if (cd) return { l: 'GET READY', c: 'tr', tm: fmt(type === 'tele' ? MATCH_END - TELEOP_START : AUTO_END), warn: false };
  if (t < AUTO_END) return { l: 'AUTO', c: '', tm: fmt(AUTO_END - t), warn: AUTO_END - t <= 10 };
  if (type === 'auto') return { l: 'END', c: 'tr', tm: '0:00', warn: false };
  if (t < TELEOP_START) return { l: 'TRANSITION', c: 'tr', tm: fmt(TELEOP_START - t), warn: TELEOP_START - t <= 5 };
  if (t < MATCH_END) return { l: t >= ENDGAME ? 'ENDGAME' : t >= FLOWER_UNLOCK ? 'FLOWERS OPEN' : 'TELEOP', c: t >= ENDGAME ? 'eg' : '', tm: fmt(MATCH_END - t), warn: MATCH_END - t <= 10 };
  return { l: 'END', c: 'tr', tm: '0:00', warn: false };
}
