// One match: Darren's odds page (split bar, score curves, who brings the points) plus our scouting, video and assignments.
import { fmt, type MatchRow, type Model } from '../lib/model';
import type { Outlook } from '../lib/sim';
import type { ScoutSummary } from '../lib/store';
import { useBoard } from '../lib/board';
import { Card, TeamNum } from '../components/ui';
import { Gaussians, SplitBar, StackBar, StackLegend, EpaNum, Swing } from '../components/charts';
import { allianceSurprise } from './MatchTable';
import { SLOT_NAMES } from './Assign';
import { usePlay, videoFor } from './Video';

type Side = 'red' | 'blue';

export function MatchPage({ model, m, look, scout }: { model: Model; m: MatchRow; look: Map<number, Outlook>; scout: Map<number, ScoutSummary> }) {
  const board = useBoard(model.ev.season, model.ev.code);
  const play = usePlay();
  const video = videoFor(model, board, m);
  const base = `/events/${model.ev.season}/${encodeURIComponent(model.ev.code)}`;
  const teams = [...m.red.map((n) => [n, 'red'] as const), ...m.blue.map((n) => [n, 'blue'] as const)];
  const epa = (n: number) => model.teams.get(n)?.epa;
  const max = Math.max(1, ...teams.map(([n]) => { const e = epa(n); return e ? Math.max(e.auto, 0) + Math.max(e.tele, 0) + Math.max(e.eg, 0) : 0; }));
  const fav: Side = m.pRed >= 0.5 ? 'red' : 'blue';
  const favP = Math.max(m.pRed, 1 - m.pRed);
  const decided = m.played && m.scoreRed !== m.scoreBlue;
  const correct = decided && (m.pRed >= 0.5) === (m.scoreRed! > m.scoreBlue!);
  const level = m.quals ? 'Qualification' : 'Playoff';
  const assigned = board.assign[m.short];
  const i = model.matches.indexOf(m);
  const prev = model.matches[i - 1], next = model.matches[i + 1];

  return (
    <>
      <nav className="crumbs">
        <a className="link back pressable" href={`${base}/matches`}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m15 18-6-6 6-6" /></svg>
          {model.ev.name}
        </a>
        <span className="grow-space" />
        {prev && <a className="btn secondary sm" href={`${base}/match/${prev.short}`}>‹ {prev.short}</a>}
        {next && <a className="btn secondary sm" href={`${base}/match/${next.short}`}>{next.short} ›</a>}
      </nav>
      <header className="pagehead row-end">
        <div>
          <div className="label">{level} · {m.played ? 'Final' : 'Upcoming'}{m.sched && !m.played ? ` · ${new Date(m.sched).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</div>
          <h1 className="display">{m.label}</h1>
        </div>
        <div className="btnrow">
          {decided && <span className={`pill ${correct ? 'pill-done' : 'pill-review'}`}>{correct ? '✓ Predicted' : '✗ Upset'}</span>}
          {video && <button className="btn secondary" onClick={() => play(m)}>▶ Watch</button>}
        </div>
      </header>

      <section className="card hero-odds">
        <div className="two">
          {(['red', 'blue'] as const).map((a) => {
            const p = a === 'red' ? m.pRed : 1 - m.pRed;
            const score = a === 'red' ? m.scoreRed : m.scoreBlue;
            const d = allianceSurprise(model, m, a === 'red' ? 'Red' : 'Blue');
            return (
              <div key={a} className={a === 'blue' ? 'tr' : ''}>
                <div className="label">{a === 'red' ? 'Red' : 'Blue'} alliance</div>
                <div className={`heropct num ${p >= 0.5 ? '' : 'dim'}`}>{Math.round(p * 100)}<span>%</span></div>
                {m.played && (
                  <div className="num muted small">
                    Scored {score}
                    {d != null && <span className={`num delta ${d > 0 ? 'good' : 'bad'}`}> {d > 0 ? '▲' : '▼'}{Math.abs(Math.round(d))} vs predicted</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="mt20"><SplitBar pRed={m.pRed} height={12} /></div>
        <div className="two mt20">
          {(['red', 'blue'] as const).map((a) => (
            <ul key={a} className={`chiplist ${a === 'blue' ? 'tr' : ''}`}>
              {(a === 'red' ? m.red : m.blue).map((n) => (
                <li key={n} className={a === 'blue' ? 'rev' : ''}>
                  <span className="bar" style={{ background: `var(--${a})` }} />
                  <TeamNum model={model} num={n} />
                  <span className="tname hide-sm">{model.teams.get(n)?.name}</span>
                </li>
              ))}
            </ul>
          ))}
        </div>
        <p className="small muted mt20">
          {favP < 0.55 ? 'A coin flip.' : favP < 0.7 ? `${fav === 'red' ? 'Red' : 'Blue'} is a slight favorite.` : `${fav === 'red' ? 'Red' : 'Blue'} is a clear favorite.`}{' '}
          Expected margin <span className="num text">{Math.abs(m.predRed - m.predBlue).toFixed(0)}</span> points{m.played ? ' (before the match)' : ''}.
        </p>
      </section>

      <div className="grid53">
        <section className="card">
          <h2>Predicted score</h2>
          <p className="label sub">Each curve is the alliance's likely score without penalties: EPA sum ± the event's typical miss.</p>
          <div className="hide-sm"><Gaussians red={{ mean: m.predRed, sd: model.sigma }} blue={{ mean: m.predBlue, sd: model.sigma }} /></div>
          <div className="show-sm"><Gaussians red={{ mean: m.predRed, sd: model.sigma }} blue={{ mean: m.predBlue, sd: model.sigma }} width={320} height={170} /></div>
        </section>

        <section className="card">
          <div className="card-head"><h2>Who brings the points</h2><StackLegend /></div>
          <ul className="bringlist">
            {teams.map(([n, a]) => {
              const e = epa(n), o = look.get(n);
              return (
                <li key={n}>
                  <div className="bringtop">
                    <span className="chip"><span className="bar" style={{ background: `var(--${a})` }} /><TeamNum model={model} num={n} /></span>
                    <span className="bringnums">{(() => { const r = model.rows.find((x) => x.num === n); return r ? <Swing swing={r.swing} all={model.rows.map((x) => x.swing)} n={r.contrib.length} compact /> : null; })()}<span className="num"><EpaNum value={fmt(e?.tot)} pct={o?.pct} /></span></span>
                  </div>
                  {e && <StackBar auto={e.auto} tele={e.tele} eg={e.eg} max={max} height={6} />}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <Card>
        <div className="card-head">
          <h2>{m.played ? 'Scouted robots' : 'Scouting'}</h2>
          <a className="btn primary" href={`${base}/scout`}>Scout{m.played ? '' : ` ${m.short}`}</a>
        </div>
        <div className="scroll"><table className="data mp">
          <thead>
            <tr>
              <th className="l">Slot</th><th className="l">Team</th><th className="l">Scout</th>
              {m.played && <><th className="r">Contribution</th><th className="r">Expected</th><th className="l">Note</th></>}
            </tr>
          </thead>
          <tbody>
            {teams.map(([n, a], k) => {
              const g = scout.get(n)?.games.find((x) => x.match === m.short);
              return (
                <tr key={n}>
                  <td className="l"><span className="chip"><span className="bar" style={{ background: `var(--${a})` }} />{SLOT_NAMES[k]}</span></td>
                  <td className="l"><TeamNum model={model} num={n} mark={g?.flag ?? undefined} /></td>
                  <td className="l">{assigned?.[k] || <span className="label">Not assigned</span>}</td>
                  {m.played && (g ? (
                    <>
                      <td className="r num">{g.noShow ? '–' : fmt(g.contrib)}</td>
                      <td className="r num muted">{fmt(g.expected)}</td>
                      <td className="l">
                        {g.noShow ? 'No-show' : g.broke ? 'Broke down' : g.flag === 'up' ? <span className="delta good">▲ Better than expected</span> : g.flag === 'down' ? <span className="delta bad">▼ Worse than expected</span> : <span className="label">As expected</span>}
                      </td>
                    </>
                  ) : <td className="l label" colSpan={3}>Not scouted</td>)}
                </tr>
              );
            })}
          </tbody>
        </table></div>
      </Card>
    </>
  );
}
