'use client';
// Award predictions (specs/008-award-predictor): the event's Awards tab, and the one-line version on team history.
import { useMemo, useState } from 'react';
import { Icon } from '@/components/Icon';
import { awardLook } from '../lib/awards';
import { useAwards } from '../lib/awardData';
import { isAwardEvent, predict, type TeamChance } from '../lib/awardModel';
import { awardName } from '../lib/ftcscout';
import type { Model } from '../lib/model';
import { isNorcal } from '../lib/norcal';
import { Card, Empty } from '../components/ui';
import { ProbBar } from '../components/charts';

const pct = (p: number) => (p > 0 && p < 0.01 ? '<1%' : `${Math.round(p * 100)}%`);
const yrs = (s: number) => `${s}–${String(s + 1).slice(2)}`;

export const hasAwards = (ev: Model['ev'], teams: number) => isNorcal(ev.code) && isAwardEvent(ev.type) && teams > 0;

export function Awards({ model }: { model: Model }) {
  const data = useAwards();
  const ok = hasAwards(model.ev, model.rows.length);
  const { season, code, start, type } = model.ev;
  const pred = useMemo(() => (ok && data && data !== 'err'
    ? predict(data.model, data.events, { season, code, start: start.slice(0, 10), type, teams: [...model.teams.keys()] }) : null), [ok, data, model.teams, season, code, start, type]);
  if (!ok) return <Card><Empty>Award predictions cover NorCal qualifiers, league tournaments and championships once the team list is out.</Empty></Card>;
  if (data === 'err') return <Card><Empty>Couldn't load award history. Check your connection and reload.</Empty></Card>;
  if (!pred || !data) return <Card><Empty>Loading award history…</Empty></Card>;

  const posted = (data.events.find((e) => e.season === season && e.code === code)?.awards ?? []).filter((a) => a[1] === 1);
  const close = new Set(pred.awards.filter((a) => a.close).map((a) => a.award));
  const name = (t: number) => model.teams.get(t)?.name ?? '';
  const base = `/events/${season}/${encodeURIComponent(code)}`;
  return (
    <>
      <p className="muted small aw-note">Based on past NorCal awards only. It can't see this year's portfolio or interview.{data.stale && <> <span className="bad">Couldn't load this season's awards, so these use past seasons.</span></>}</p>
      <Card className="flush">
        <div className="card-head pad"><h2>Chance of a judged award</h2><span className="muted small">Tap a team to see why</span></div>
        <div className="aw-row aw-head label" aria-hidden><span>Team</span><span>Any award</span><span>Inspire</span><span>Most likely</span></div>
        <ul className="aw-list">
          {pred.teams.map((t) => <Row key={t.team} t={t} name={name(t.team)} close={close} won={posted.filter((a) => a[2] === t.team).map((a) => a[0])} />)}
        </ul>
      </Card>
      <div className="aw-cards">
        {pred.awards.map(({ award, close: tooClose, top }) => {
          const { icon, tone } = awardLook(award);
          const winners = posted.filter((a) => a[0] === award).map((a) => a[2]);
          const line = (team: number, p: number | null) => (
            <li key={team}><a href={`${base}/team/${team}`}><b className="num">{team}</b> <span className="muted">{name(team)}</span></a>
              {winners.includes(team) ? <span className="pill pill-done">Winner</span> : null}{p == null ? null : <ProbBar p={p} width={48} />}</li>
          );
          const p = new Map(pred.teams.map((t) => [t.team, t.by[award]]));
          return (
            <Card key={award} className={`tone-${tone}`}>
              <div className="aw-title"><span className="icontile"><Icon k={icon} size={22} /></span><h2>{award} Award</h2></div>
              {winners.length > 0 || !tooClose ? <ul className="aw-top">
                {winners.map((t) => line(t, tooClose ? null : p.get(t) ?? null))}
                {!tooClose && top.filter((x) => !winners.includes(x.team)).map((x) => line(x.team, x.p))}
              </ul> : null}
              {tooClose && <p className="muted small">Too close to call</p>}
            </Card>
          );
        })}
      </div>
    </>
  );
}

function Row({ t, name, close, won }: { t: TeamChance; name: string; close: Set<string>; won: string[] }) {
  const [open, setOpen] = useState(false);
  const likely = Object.entries(t.by).filter(([a, p]) => a !== 'Inspire' && !close.has(a) && p >= 0.01).sort((a, b) => b[1] - a[1]).slice(0, 2);
  return (
    <li>
      <button className="aw-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="aw-team"><b className="num">{t.team}</b> <span className="tname">{name}</span>
          {won.map((a) => <span key={a} className="pill pill-done">Won {a}</span>)}
          {t.isNew && <span className="pill outline">No NorCal history</span>}</span>
        <span className="aw-any"><span className="sr">Any award </span><ProbBar p={t.any} /></span>
        <span className="num aw-insp"><span className="aw-lab label">Inspire </span>{pct(t.by.Inspire ?? 0)}</span>
        <span className="aw-likely">{likely.map(([a, p]) => <span key={a} className={`pill tone-${awardLook(a).tone}`}><Icon k={awardLook(a).icon} size={16} />{a} {pct(p)}</span>)}</span>
      </button>
      {open && (t.past.length
        ? <ul className="aw-past">{t.past.map((a, i) => <li key={i}>{awardName(a.award, a.placement)} · {yrs(a.season)}</li>)}</ul>
        : <p className="aw-past">No judged awards at NorCal events since 2021.</p>)}
    </li>
  );
}

/** "Any award 64% · Inspire 22%" for a team's upcoming NorCal event; nothing for any other event. */
export function AwardLine({ season, code, team }: { season: number; code: string; team: number }) {
  const data = useAwards();
  const t = useMemo(() => {
    const e = data && data !== 'err' ? data.events.find((x) => x.season === season && x.code === code) : undefined;
    if (!e || !data || data === 'err' || !isAwardEvent(e.type) || e.start < new Date().toLocaleDateString('en-CA') || !e.teams.includes(team)) return null;
    return predict(data.model, data.events, e).teams.find((x) => x.team === team) ?? null;
  }, [data, season, code, team]);
  if (!t) return null;
  return <p className="small"><a className="icolink" href={`/events/${season}/${encodeURIComponent(code)}/awards`}><Icon k="ribbon" size={16} />Any award {pct(t.any)} · Inspire {pct(t.by.Inspire ?? 0)}</a></p>;
}
