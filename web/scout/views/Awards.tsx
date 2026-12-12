'use client';
// Award predictions (specs/008-award-predictor, specs/009-award-joint-model): the event's Awards tab, with JSR and the
// live what-if (mark announced winners by long-press, right-click or the ⋯ button), and the line used on team history.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { awardLook } from '../lib/awards';
import { useAwards } from '../lib/awardData';
import { isAwardEvent, predict, type Prediction, type TeamChance } from '../lib/awardModel';
import { awardName } from '../lib/ftcscout';
import type { Model } from '../lib/model';
import { isNorcal } from '../lib/norcal';
import { Card, Empty } from '../components/ui';
import { ProbBar } from '../components/charts';

type Tint = React.CSSProperties & { '--tone'?: string };
const tint = (type: string): Tint => ({ '--tone': awardLook(type).color });

/** Real finals result from the playoff matches already loaded: the alliance with 2 wins (best of 3), or the lone double-elim final. */
export function finalsResult(model: Model): { winner: number[]; finalist: number[] } | null {
  const po = model.matches.filter((m) => !m.quals && m.played && m.scoreRed !== m.scoreBlue);
  let fin = po.filter((m) => m.raw.tournamentLevel === 'Finals');
  const last = po[po.length - 1];
  if (!fin.length && last?.raw.tournamentLevel === 'DoubleElim') fin = [last];
  if (!fin.length) return null;
  const key = (t: number[]) => [...t].sort((a, b) => a - b).join(',');
  const wins = new Map<string, { teams: number[]; w: number }>(), seen = new Map<string, number[]>();
  for (const m of fin) {
    seen.set(key(m.red), m.red); seen.set(key(m.blue), m.blue);
    const w = m.scoreRed! > m.scoreBlue! ? m.red : m.blue;
    wins.set(key(w), { teams: w, w: (wins.get(key(w))?.w ?? 0) + 1 });
  }
  const top = [...wins.values()].sort((a, b) => b.w - a.w)[0];
  if (!top || (top.w < 2 && fin.length > 1)) return null;
  const other = [...seen.entries()].find(([k]) => k !== key(top.teams));
  return { winner: top.teams, finalist: other?.[1] ?? [] };
}

const pct = (p: number) => (p > 0 && p < 0.01 ? '<1%' : `${Math.round(p * 100)}%`);
const yrs = (s: number) => `${s}–${String(s + 1).slice(2)}`;
const sign = (x: number) => `${x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)}`;
/** "JSR 1.8 ± 0.4" */
export const jsrText = (t: TeamChance) => `JSR ${sign(t.jsr)}${t.sd ? ` ± ${t.sd.toFixed(1)}` : ''}`;
const times = (x: number) => (x >= 10 ? Math.round(x) : x.toFixed(1)) + '×';

export const hasAwards = (ev: Model['ev'], teams: number) => isNorcal(ev.code) && isAwardEvent(ev.type) && teams > 0;

type Marks = Record<string, number>;
type Menu = { team: number; x: number; y: number };

export function Awards({ model }: { model: Model }) {
  const data = useAwards();
  const ok = hasAwards(model.ev, model.rows.length);
  const { season, code, start, type } = model.ev;
  const [marks, setMarks] = useState<Marks>({});
  const [menu, setMenu] = useState<Menu | null>(null);
  const posted = useMemo(() => (data && data !== 'err' ? data.events.find((e) => e.season === season && e.code === code)?.awards ?? [] : [])
    .filter((a) => a[1] === 1), [data, season, code]);
  const pred = useMemo(() => (ok && data && data !== 'err'
    ? predict(data.model, data.events, { season, code, start: start.slice(0, 10), type, teams: [...model.teams.keys()] }, marks) : null),
  [ok, data, model.teams, season, code, start, type, marks]);
  if (!ok) return <Card><Empty>Award predictions cover NorCal qualifiers, league tournaments and championships once the team list is out.</Empty></Card>;
  if (data === 'err') return <Card><Empty>Couldn't load award history. Check your connection and reload.</Empty></Card>;
  if (!pred || !data) return <Card><Empty>Loading award history…</Empty></Card>;

  const final = finalsResult(model);
  const close = new Set(pred.awards.filter((a) => a.close).map((a) => a.award));
  const name = (t: number) => model.teams.get(t)?.name ?? '';
  const base = `/events/${season}/${encodeURIComponent(code)}`;
  const open = (team: number, x: number, y: number) => setMenu({ team, x, y });
  const marked = Object.keys(marks).length;
  return (
    <>
      <p className="muted small aw-note">Based on past NorCal awards only. It can't see this year's portfolio or interview. <a href="#aw-how">How it works</a>{data.stale && <> <span className="bad">Couldn't load this season's awards, so these use past seasons.</span></>}</p>
      {marked > 0 && (
        <div className="aw-whatif" role="status">
          <span><b>What-if:</b> {marked} award{marked > 1 ? 's' : ''} marked{pred.impossible && <> · <span className="bad">no outcome fits these marks</span></>}</span>
          <button className="ghost small" onClick={() => setMarks({})}>Reset</button>
        </div>
      )}
      <Card className="flush">
        <div className="card-head pad"><h2>Chance of a judged award</h2><span className="muted small">Tap a team to see why · hold or right-click to mark a winner</span></div>
        <div className="aw-row aw-head label" aria-hidden><span>Team</span><span>JSR</span><span>Any award</span><span>Inspire</span><span>Most likely</span></div>
        <ul className="aw-list">
          {pred.teams.map((t) => <Row key={t.team} t={t} name={name(t.team)} close={close} awards={pred.awards.map((a) => a.award)}
            won={[...posted.filter((a) => a[2] === t.team).map((a) => a[0]), ...Object.keys(marks).filter((a) => marks[a] === t.team)]} onMenu={open} />)}
        </ul>
      </Card>
      <div className="aw-cards">
        {(['Winner', 'Finalist'] as const).map((type) => {
          const teams = final?.[type === 'Winner' ? 'winner' : 'finalist'] ?? [];
          return (
            <section key={type} className="card awcard" style={tint(type)}>
              <div className="aw-title"><span className="icontile"><Icon k={awardLook(type).icon} size={22} /></span><h2>{type === 'Winner' ? 'Winning' : 'Finalist'} Alliance</h2></div>
              {teams.length ? (
                <ul className="aw-top">
                  {teams.map((t) => (
                    <li key={t} className="aw-hold"><a href={`${base}/team/${t}`}><b className="num">{t}</b> <span className="muted">{name(t)}</span></a>{type === 'Winner' ? <span className="awtag">Winner</span> : null}</li>
                  ))}
                </ul>
              ) : <p className="muted small">Decided in the finals; shown here once the results are in.</p>}
            </section>
          );
        })}
        {pred.awards.map(({ award, close: tooClose, top }) => {
          const { icon } = awardLook(award);
          const mark = marks[award], winners = posted.filter((a) => a[0] === award).map((a) => a[2]);
          const p = new Map(pred.teams.map((t) => [t.team, t.by[award]]));
          const line = (team: number, pr: number | null, pill?: string, rank = 0) => (
            <Hold key={team} as="li" onMenu={(x, y) => open(team, x, y)}>
              <a href={`${base}/team/${team}`}><b className="num">{team}</b> <span className="muted">{name(team)}</span></a>
              {pill ? <span className="awtag">{pill}</span> : null}
              {pr == null ? null : <span className="awodds"><span className="awbar"><i style={{ width: `${Math.max(pr, 0.015) * 100}%`, opacity: [1, 0.6, 0.35][rank] ?? 0.35 }} /></span><span className="num">{pct(pr)}</span></span>}
            </Hold>
          );
          return (
            <section key={award} className="card awcard" style={tint(award)}>
              <div className="aw-title"><span className="icontile"><Icon k={icon} size={22} /></span><h2>{award} Award</h2></div>
              {mark != null ? <ul className="aw-top">{line(mark, null, 'Marked')}</ul>
                : winners.length > 0 || !tooClose ? <ul className="aw-top">
                  {winners.map((t) => line(t, tooClose ? null : p.get(t) ?? null, 'Winner'))}
                  {!tooClose && top.filter((x) => !winners.includes(x.team)).map((x, i) => line(x.team, x.p, undefined, winners.length + i))}
                </ul> : null}
              {mark == null && !winners.length && tooClose && <p className="muted small">Too close to call</p>}
            </section>
          );
        })}
      </div>
      <How sigma0={data.model.sigma0 ?? 0} />
      {menu && <MarkMenu menu={menu} pred={pred} fixed={marks} marks={marks} posted={new Set(posted.map((a) => a[0]))}
        onPick={(m) => { setMarks(m); setMenu(null); }} onClose={() => setMenu(null)} />}
    </>
  );
}

/** Long-press (touch, 500 ms) or right-click opens the menu; a long-press swallows the click that follows. */
function useHold(onMenu: (x: number, y: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), fired = useRef(false), at = useRef({ x: 0, y: 0 });
  const stop = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => stop, []);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false;
      if (e.pointerType === 'mouse') return;
      at.current = { x: e.clientX, y: e.clientY };
      stop();
      timer.current = setTimeout(() => { fired.current = true; onMenu(at.current.x, at.current.y); }, 500);
    },
    onPointerMove: (e: React.PointerEvent) => { if (Math.hypot(e.clientX - at.current.x, e.clientY - at.current.y) > 10) stop(); },
    onPointerUp: stop, onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); stop(); onMenu(e.clientX, e.clientY); },
    onClickCapture: (e: React.MouseEvent) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false; } },
  };
}

function Hold({ as: As, onMenu, children }: { as: 'li'; onMenu: (x: number, y: number) => void; children: React.ReactNode }) {
  return <As className="aw-hold" {...useHold(onMenu)}>{children}</As>;
}

function Row({ t, name, close, won, awards, onMenu }: { t: TeamChance; name: string; close: Set<string>; won: string[]; awards: string[];
  onMenu: (team: number, x: number, y: number) => void }) {
  const [open, setOpen] = useState(false);
  const hold = useHold((x, y) => onMenu(t.team, x, y));
  const likely = Object.entries(t.by).filter(([a, p]) => a !== 'Inspire' && !close.has(a) && p >= 0.01).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const fromButton = (e: React.MouseEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); onMenu(t.team, r.right, r.bottom); };
  return (
    <li className="aw-li">
      <button className="aw-row aw-hold" aria-expanded={open} onClick={() => setOpen(!open)} {...hold}>
        <span className="aw-team"><b className="num">{t.team}</b> <span className="tname">{name}</span>
          {won.map((a) => <span key={a} className="pill pill-done">Won {a}</span>)}
          {t.isNew && <span className="pill outline">No NorCal history</span>}</span>
        <span className="num aw-jsr"><span className="aw-lab label">JSR </span>{sign(t.jsr)}{t.sd ? <span className="muted"> ± {t.sd.toFixed(1)}</span> : null}</span>
        <span className="aw-any"><span className="sr">Any award </span><ProbBar p={t.any} /></span>
        <span className="num aw-insp"><span className="aw-lab label">Inspire </span>{pct(t.by.Inspire ?? 0)}</span>
        <span className="aw-likely">{likely.map(([a, p]) => <span key={a} className="pill" style={tint(a)}><Icon k={awardLook(a).icon} size={16} />{a} {pct(p)}</span>)}</span>
      </button>
      <button className="aw-more" aria-label={`Mark ${t.team} as a winner`} aria-haspopup="menu" onClick={fromButton}>⋯</button>
      {open && (
        <div className="aw-past">
          <p>{jsrText(t)}: about {times(Math.exp(t.jsr))} the odds of a returning team with no awards{t.sd ? ', give or take' : ''}.</p>
          <ul className="aw-by">{awards.map((a) => <li key={a}><span style={tint(a)}><Icon k={awardLook(a).icon} size={16} /></span>{a}<span className="num">{close.has(a) ? '–' : pct(t.by[a] ?? 0)}</span></li>)}</ul>
          {t.past.length
            ? <ul>{t.past.map((a, i) => <li key={i}>{awardName(a.award, a.placement)} · {yrs(a.season)}</li>)}</ul>
            : <p>No judged awards at NorCal events since 2021.</p>}
          <button className="linkbtn" onClick={fromButton}>What if {t.team} wins…</button>
        </div>
      )}
    </li>
  );
}

function MarkMenu({ menu, pred, fixed, marks, posted, onPick, onClose }: { menu: Menu; pred: Prediction; fixed: Marks; marks: Marks;
  posted: Set<string>; onPick: (m: Marks) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: menu.x, top: menu.y, visibility: 'hidden' as 'hidden' | 'visible' });
  const t = pred.teams.find((x) => x.team === menu.team);
  useLayoutEffect(() => { // keep the whole menu on screen, above the phone tab bar
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const bar = [...document.querySelectorAll('nav')].find((n) => n.offsetHeight && getComputedStyle(n).position === 'fixed'
      && n.getBoundingClientRect().top > innerHeight / 2)?.getBoundingClientRect();
    const bottom = (bar ? bar.top : innerHeight) - 8;
    setAt({ left: Math.max(8, Math.min(menu.x, innerWidth - r.width - 8)), top: Math.max(8, Math.min(menu.y, bottom - r.height)), visibility: 'visible' });
  }, [menu.x, menu.y]);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('pointerdown', away, true); addEventListener('keydown', key); addEventListener('scroll', onClose, true);
    ref.current?.querySelector('button')?.focus({ preventScroll: true });
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', key); removeEventListener('scroll', onClose, true); };
  }, [onClose]);
  if (!t) return null;
  const mine = Object.entries(marks).filter(([a, x]) => x === t.team && !posted.has(a)).map(([a]) => a);
  const without = Object.fromEntries(Object.entries(marks).filter(([, x]) => x !== t.team));
  return (
    <div ref={ref} className="aw-menu" role="menu" style={at}>
      <p className="label">Team {t.team} won…</p>
      {pred.awards.map(({ award }) => {
        const blocked = posted.has(award) || (award === 'Inspire' && t.noInspire);
        return <button key={award} role="menuitem" disabled={blocked} aria-checked={fixed[award] === t.team}
          onClick={() => onPick({ ...without, [award]: t.team })}>
          <Icon k={awardLook(award).icon} size={16} />{award}{fixed[award] === t.team ? ' ✓' : blocked && award === 'Inspire' && t.noInspire ? ' (won it already)' : ''}</button>;
      })}
      {mine.length > 0 && <button role="menuitem" onClick={() => onPick(without)}>Clear</button>}
    </div>
  );
}

function How({ sigma0 }: { sigma0: number }) {
  return (
    <Card>
      <h2 id="aw-how">How it works</h2>
      <p className="small"><b>JSR</b> (Judged Strength Rating) is a team&apos;s judging strength from its past NorCal awards, in log-odds:
        0 is a returning team that has never won a judged award, and +1 means about 2.7× its odds. Each team also leans toward some awards.</p>
      <p className="small">At an event, Inspire is picked first, then each award goes to a team that hasn&apos;t won one yet, with chances
        proportional to e^(JSR + lean) among the teams still eligible. The event is simulated 2,000 times{sigma0 ? <>, with each team&apos;s JSR
        drawn from its ± range each time (wider for teams with less history)</> : null}. A team&apos;s chance is how often it wins. The model was
        fitted on NorCal awards since 2021 and checked on seasons it hadn&apos;t seen.</p>
      <p className="small muted">Mark a winner (hold, right-click or ⋯) and the rest is simulated again with that award fixed.</p>
    </Card>
  );
}

/** "Any award 64% · Inspire 22% · JSR 1.2" for a team's upcoming NorCal event; nothing for any other event. */
export function AwardLine({ season, code, team }: { season: number; code: string; team: number }) {
  const data = useAwards();
  const t = useMemo(() => {
    const e = data && data !== 'err' ? data.events.find((x) => x.season === season && x.code === code) : undefined;
    if (!e || !data || data === 'err' || !isAwardEvent(e.type) || e.start < new Date().toLocaleDateString('en-CA') || !e.teams.includes(team)) return null;
    return predict(data.model, data.events, e).teams.find((x) => x.team === team) ?? null;
  }, [data, season, code, team]);
  if (!t) return null;
  return <p className="small"><a className="icolink" href={`/events/${season}/${encodeURIComponent(code)}/awards`}><Icon k="ribbon" size={16} />Any award {pct(t.any)} · Inspire {pct(t.by.Inspire ?? 0)} · {jsrText(t)}</a></p>;
}
