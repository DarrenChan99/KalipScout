import { useState } from 'react';
import { RP_NAMES } from '../lib/api';
import { fmt, type MatchRow, type Model } from '../lib/model';
import type { ScoutGame, ScoutSummary } from '../lib/store';
import { useBoard } from '../lib/board';
import { RpDots, TeamNum } from '../components/ui';
import { usePlay, videoFor } from './Video';

/** Alliance scored clearly more or less than predicted (no penalties): 1.5× the event's typical miss, and 10+ points. */
export function allianceSurprise(model: Model, m: MatchRow, side: 'Red' | 'Blue') {
  const np = side === 'Red' ? m.npRed : m.npBlue;
  if (!m.played || np == null) return null;
  const diff = np - (side === 'Red' ? m.predRed : m.predBlue);
  return Math.abs(diff) > Math.max(10, 1.5 * model.sigma) ? diff : null;
}
const gameOf = (scout: Map<number, ScoutSummary> | undefined, team: number, m: MatchRow) => scout?.get(team)?.games.find((g) => g.match === m.short);

/** Robot-level note for the tooltip, from scouting. */
function robotNote(g: ScoutGame) {
  if (g.noShow) return 'Scouted: no-show';
  const parts = [`Scouted contribution ${fmt(g.contrib)}`];
  if (g.expected != null) parts.push(`expected ${fmt(g.expected)}`);
  if (g.broke) parts.push('broke down');
  return parts.join(' · ');
}

export function hasSurprise(model: Model, m: MatchRow, scout?: Map<number, ScoutSummary>) {
  return allianceSurprise(model, m, 'Red') != null || allianceSurprise(model, m, 'Blue') != null ||
    [...m.red, ...m.blue].some((t) => gameOf(scout, t, m)?.flag);
}

/** Match list in scoreboard style. With `focus`, the table is from that team's point of view. */
export function MatchTable({ model, matches, focus, scout }: { model: Model; matches: MatchRow[]; focus?: number; scout?: Map<number, ScoutSummary> }) {
  const quals = matches.filter((m) => m.quals);
  const elims = matches.filter((m) => !m.quals);
  const rpNames = RP_NAMES[model.ev.season];
  return (
    <div className="scroll">
      <table className="data mt">
        {[['Qualifications', quals], ['Playoffs', elims]].map(([title, list]) =>
          (list as MatchRow[]).length ? (
            <tbody key={title as string}>
              <tr className="mt-head">
                <th className="l">{title as string}</th>
                <th colSpan={2}>Red</th>
                <th colSpan={2}>Blue</th>
                <th colSpan={4}>Final</th>
                <th>Win chance</th>
                <th colSpan={2}>Pred</th>
                {focus != null && <th>Result</th>}
                <th aria-label="Video" />
              </tr>
              {(list as MatchRow[]).map((m) => <Row key={m.key} m={m} model={model} focus={focus} rpNames={rpNames} scout={scout} />)}
            </tbody>
          ) : null,
        )}
      </table>
    </div>
  );
}

/** Win chance bar (red vs blue only) with a hover/focus card: each team's number, name and EPA. */
function WinChance({ m, model }: { m: MatchRow; model: Model }) {
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const pr = Math.round(m.pRed * 100), pb = 100 - pr;
  const open = (e: React.SyntheticEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const up = r.bottom + 230 > innerHeight && r.top > 240;
    setAt({ x: Math.max(8, Math.min(r.left + r.width / 2 - 190, innerWidth - 388)), y: up ? r.top - 8 : r.bottom + 8, up });
  };
  const side = (name: 'Red' | 'Blue', nums: number[], p: number, sum: number) => (
    <div className={`wc-side ${name.toLowerCase()}`}>
      <div className="wc-sidehead"><span>{name.toUpperCase()} · {p}%</span><span className="num">{Math.round(sum)} pred</span></div>
      {nums.map((n) => {
        const t = model.teams.get(n);
        return <div key={n} className="wc-team"><b className="num">{n}</b><span>{t?.name || '–'}</span><b className="num epa">{t ? fmt(t.epa.tot) : '–'}</b></div>;
      })}
    </div>
  );
  return (
    <div className="winch" tabIndex={0} onMouseEnter={open} onFocus={open} onMouseLeave={() => setAt(null)} onBlur={() => setAt(null)}
      onKeyDown={(e) => { if (e.key === 'Escape') setAt(null); }}
      aria-label={`${m.label} win chance: red ${pr}%, blue ${pb}%`}>
      <div className="wc-pcts"><span className="r num" style={{ opacity: pr >= 50 ? 1 : 0.6 }}>{pr}%</span><span className="b num" style={{ opacity: pb >= 50 ? 1 : 0.6 }}>{pb}%</span></div>
      <div className="wc-bar"><i style={{ width: `${pr}%` }} /></div>
      {at && (
        <div className="wc-pop" role="tooltip" style={{ left: at.x, top: at.y, transform: at.up ? 'translateY(-100%)' : undefined }}>
          <div className="wc-title"><b>{m.label} prediction</b><span>{pr === pb ? 'Toss-up' : `${pr > pb ? 'Red' : 'Blue'} favored`}</span></div>
          <div className="wc-grid">{side('Red', m.red, pr, m.predRed)}{side('Blue', m.blue, pb, m.predBlue)}</div>
          <p>EPA sum per alliance = predicted score</p>
        </div>
      )}
    </div>
  );
}

function Row({ m, model, focus, rpNames, scout }: { m: MatchRow; model: Model; focus?: number; rpNames?: string[]; scout?: Map<number, ScoutSummary> }) {
  const play = usePlay();
  const board = useBoard(model.ev.season, model.ev.code);
  const video = videoFor(model, board, m);
  const side: 'Red' | 'Blue' | undefined = focus == null ? undefined : m.red.includes(focus) ? 'Red' : m.blue.includes(focus) ? 'Blue' : undefined;
  const redWon = m.played && m.scoreRed! > m.scoreBlue!;
  const blueWon = m.played && m.scoreBlue! > m.scoreRed!;
  const scoreClass = (mine: 'Red' | 'Blue', won: boolean) => {
    if (!m.played) return '';
    if (side) return side === mine ? (won ? 'good' : m.scoreRed === m.scoreBlue ? '' : 'bad') : '';
    return won ? (mine === 'Red' ? 'red' : 'blue') : '';
  };
  const predRedWins = m.predRed >= m.predBlue;
  const pad = (a: number[]) => [a[0], a[1]];
  // Upset: the winner had under a 40% pre-match chance
  const upset = m.played && m.scoreRed !== m.scoreBlue && (redWon ? m.pRed : 1 - m.pRed) < 0.4;
  const team = (n: number | undefined, i: number, color: 'red' | 'blue') => {
    if (n == null) return <td key={color + i} />;
    const g = gameOf(scout, n, m);
    return <td key={color + i}><TeamNum model={model} num={n} focus={focus} color={color} mark={g?.flag ?? undefined} note={g ? robotNote(g) : undefined} /></td>;
  };
  const score = (s: 'Red' | 'Blue', won: boolean) => {
    const d = allianceSurprise(model, m, s);
    const np = s === 'Red' ? m.npRed : m.npBlue;
    const pred = s === 'Red' ? m.predRed : m.predBlue;
    return (
      <td className={`score ${scoreClass(s, won)} ${won ? 'won' : ''}`}>
        {m.played ? s === 'Red' ? m.scoreRed : m.scoreBlue : ''}
        {d != null && <span className={`surprise ${d > 0 ? 'up' : 'down'}`} data-tip={`${s} scored ${np} without penalties: ${Math.abs(Math.round(d))} ${d > 0 ? 'more' : 'less'} than the ${Math.round(pred)} predicted`} />}
      </td>
    );
  };
  return (
    <tr className={focus != null && !side ? 'dim' : ''}>
      <td className="l name"><a href={`/events/${model.ev.season}/${encodeURIComponent(model.ev.code)}/match/${m.short}`} data-tip="Odds, score curves and scouting for this match">{m.label}</a></td>
      {pad(m.red).map((n, i) => team(n, i, 'red'))}
      {pad(m.blue).map((n, i) => team(n, i, 'blue'))}
      <td className="rp"><RpDots rp={m.rpRed} color="red" names={rpNames} /></td>
      {score('Red', redWon)}
      {score('Blue', blueWon)}
      <td className="rp l"><RpDots rp={m.rpBlue} color="blue" names={rpNames} /></td>
      <td className="oddcell">
        <WinChance m={m} model={model} />
        {upset && <span className="upsetpill" data-tip="Upset: the predicted underdog won">Upset · {Math.round((redWon ? m.pRed : 1 - m.pRed) * 100)}%</span>}
      </td>
      <td className={`pred ${predRedWins ? 'won' : ''}`}>{Math.round(m.predRed)}</td>
      <td className={`pred ${!predRedWins ? 'won' : ''}`}>{Math.round(m.predBlue)}</td>
      {focus != null && <td className="res">{m.played && side && m.scoreRed !== m.scoreBlue
        ? ((side === 'Red') === redWon ? <span className="respill win">Win</span> : <span className="respill loss">Loss</span>)
        : m.played && side ? <span className="respill">Tie</span> : null}</td>}
      <td className="vid">
        {video ? (
          <button className={`playbtn ${video.exact ? '' : 'rough'}`} onClick={() => play(m)} aria-label={`Watch ${m.label}`}
            data-tip={video.exact ? `Watch ${m.label}` : 'Watch the day\'s stream (match timing not set)'}>▶</button>
        ) : null}
      </td>
    </tr>
  );
}
