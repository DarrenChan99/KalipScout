import { Swing } from '../components/charts';
import { fmt, sosWord, type Model } from '../lib/model';
import type { ScoutSummary } from '../lib/store';
import { Card, Empty, Spark } from '../components/ui';
import { MatchTable } from './MatchTable';
import { sosClass } from './Rankings';

const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');

export function TeamPage({ model, num, scout, all }: { model: Model; num: number; scout?: ScoutSummary; all?: Map<number, ScoutSummary> }) {
  const t = model.teams.get(num);
  if (!t) return <Card><Empty>Team {num} isn't at this event.</Empty></Card>;
  const matches = model.matches.filter((m) => m.red.includes(num) || m.blue.includes(num));
  return (
    <>
      <header className="tp-head">
        <div>
          <h1 className="big"><span className="num">{t.num}</span> {t.name}</h1>
          <p className="muted">{model.ev.name}</p>
          <div className="btnrow"><a className="btn" href={`/teams/${t.num}`}>Team history →</a></div>
        </div>
        {t.hist.length > 1 && (
          <div className="tile tp-spark">
            <div className="lbl spread"><span>EPA over the event</span><span className="num">{fmt(t.hist[0])} → {fmt(t.hist[t.hist.length - 1])}</span></div>
            <Spark h={t.hist} />
          </div>
        )}
      </header>
      <section className="tp-tiles" aria-label="Summary">
        <div className="tile"><div className="lbl">Rank</div><div className="tpval num">{t.rank ?? '–'}{t.rank != null && <small> of {model.rows.length}</small>}</div></div>
        <div className="tile"><div className="lbl">Record</div><div className="tpval num">{t.w}–{t.l}{t.t ? `–${t.t}` : ''}</div></div>
        <div className="epabig">
          <div><div className="lbl">EPA</div><p>points added per match<br />{t.epaRank}{ord(t.epaRank)} of {model.rows.length} here</p></div>
          <b className="num">{fmt(t.epa.tot)}</b>
        </div>
      </section>
      <div className="tp-strip">
        <span><i className="lbl">Auto</i><b className="num">{fmt(t.epa.auto)}</b></span>
        <span><i className="lbl">Teleop</i><b className="num">{fmt(t.epa.tele)}</b></span>
        <span><i className="lbl">Endgame</i><b className="num">{fmt(t.epa.eg)}</b></span>
        <span><i className="lbl">OPR</i><b className="num">{fmt(t.opr)}</b></span>
        <span><i className="lbl">Swing</i><b><Swing swing={t.swing} all={model.rows.map((r) => r.swing)} n={t.contrib.length} /></b></span>
        {scout?.sepa && <span data-tip={`From ${scout.n} scouted match${scout.n > 1 ? 'es' : ''}: auto ${fmt(scout.sepa.auto)}, teleop ${fmt(scout.sepa.tele)}, endgame ${fmt(scout.sepa.eg)}`}><i className="lbl">Scout EPA</i><b className="num scoutval">{fmt(scout.sepa.tot)}</b></span>}
        {t.sos != null && <span data-tip={`An average team would expect ${fmt(t.sosEW)} wins of ${t.sosN}`}><i className="lbl">Schedule</i><b className={`pill outline ${sosClass(t.sos)}`}>{sosWord(t.sos)} <span className="num">{Math.round(t.sos * 100)}</span></b></span>}
      </div>
      <Card className="flush">
        <div className="card-head pad"><h2>Matches</h2><span className="muted">{matches.filter((m) => m.played).length} played · {matches.filter((m) => !m.played).length} to come</span></div>
        {matches.length ? <MatchTable model={model} matches={matches} focus={num} scout={all} /> : <Empty>No matches scheduled yet.</Empty>}
      </Card>

      <Card>
        <div className="card-head"><h2>Scouting</h2><p className="muted">From your scouts' entries on this device</p></div>
        {!scout || (!scout.n && !scout.pit) ? <Empty>No scouting for this team yet. Use the Scout tab.</Empty> : (
          <div className="scoutgrid">
            {scout.n > 0 && (
              <div>
                <h3>{scout.n} scouted match{scout.n > 1 ? 'es' : ''}</h3>
                <table className="cmp">
                  <thead><tr><th className="l" /><th>Match EPA</th><th>Scout EPA</th><th>Scouted avg</th></tr></thead>
                  <tbody>
                    {(['auto', 'tele', 'eg', 'tot'] as const).map((k) => (
                      <tr key={k}><td className="l">{{ auto: 'Auto', tele: 'Teleop', eg: 'Endgame', tot: 'Total' }[k]}</td>
                        <td>{fmt(t.epa[k])}</td><td className="scoutval">{fmt(scout.sepa?.[k])}</td><td>{fmt(scout[k])}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="muted small">Scout EPA's total includes alliance-wide points credited by shot share; auto, teleop and endgame are the robot's own points.</p>
                <dl className="kv">
                  <dt data-tip="Own points plus alliance-wide points credited by its share of the alliance's shots">Contribution</dt><dd>{fmt(scout.contrib)} pts</dd>
                  <dt data-tip="Average share of its alliance's score (no penalties)">Alliance share</dt><dd>{scout.share == null ? '–' : `${Math.round(scout.share * 100)}%`}</dd>
                  <dt>Driving</dt><dd>{scout.driving ? `${fmt(scout.driving)} / 5` : '–'}</dd>
                  <dt>Defense</dt><dd>{scout.defense ? `${fmt(scout.defense)} / 5` : '–'}</dd>
                  <dt>Reliability</dt><dd>{Math.round(scout.reliability * 100)}%</dd>
                  <dt>Auto align</dt><dd>{!scout.align.of ? '–' : scout.align.always + scout.align.some === 0 ? 'Never seen' : `${scout.align.always + scout.align.some} of ${scout.align.of} matches${scout.align.some ? ` (${scout.align.some} sometimes)` : ''}`}</dd>
                </dl>
              </div>
            )}
            {scout.games.length > 0 && <Contribution scout={scout} />}
            {scout.pit && (
              <div>
                <h3>Pit report</h3>
                <dl className="kv">
                  <dt>Drivetrain</dt><dd>{scout.pit.drive || '–'}</dd>
                  <dt>Cycle time</dt><dd>{scout.pit.cycle ? `${scout.pit.cycle}s` : '–'}</dd>
                </dl>
                {scout.pit.caps.length > 0 && <p className="chips">{scout.pit.caps.map((c) => <span key={c}>{c}</span>)}</p>}
                {scout.pit.autos && <p><b>Autos:</b> {scout.pit.autos}</p>}
                {scout.pit.best && <p><b>Best part:</b> {scout.pit.best}</p>}
                {scout.pit.notes && <p><b>Notes:</b> {scout.pit.notes}</p>}
              </div>
            )}
            {scout.notes.length > 0 && (
              <div>
                <h3>Match notes</h3>
                <ul className="notes">{scout.notes.map((n, i) => <li key={i}><b>{n.match}</b> {n.text} <span className="muted">· {n.scout || 'anon'}</span></li>)}</ul>
              </div>
            )}
          </div>
        )}
      </Card>
    </>
  );
}

/** Per-match contribution: own points, credited alliance points by shot share, and how it compared to expectations. */
function Contribution({ scout }: { scout: ScoutSummary }) {
  const tips = scout.games.some((g) => g.tips != null);
  return (
    <div className="wide">
      <h3>Contribution by match</h3>
      <p className="muted small">Points that score for the whole alliance (hive tips, bonuses) are split between the two robots by their share of the alliance's shots. Unscouted partners count at their scouting average.</p>
      <div className="scroll">
        <table className="rk">
          <thead><tr>
            <th className="l">Match</th><th>Own pts</th><th>Shots</th>{tips && <th data-tip="Hive tips the scout saw this robot cause">Tips</th>}<th>Shot share</th><th>Credited</th><th>Contribution</th><th>Of alliance</th><th>Expected</th><th className="l">vs expected</th>
          </tr></thead>
          <tbody>
            {scout.games.map((g) => (
              <tr key={g.match} className={g.flag ? `flag-${g.flag}` : ''}>
                <td className="l"><b>{g.match}</b> <span className={g.alliance === 'Red' ? 'red' : 'blue'}>{g.alliance}</span></td>
                <td>{g.noShow ? '–' : g.direct}</td>
                <td>{g.noShow ? '–' : g.shots}</td>
                {tips && <td>{g.tips ?? '–'}</td>}
                <td>{g.shotShare == null ? '–' : `${Math.round(g.shotShare * 100)}%`}</td>
                <td>{g.credited == null ? <span className="muted" data-tip="Waiting for the official score">…</span> : fmt(g.credited)}</td>
                <td><b>{fmt(g.contrib)}</b></td>
                <td>{g.share == null ? '–' : `${Math.round(g.share * 100)}%`}</td>
                <td className="muted">{fmt(g.expected)}</td>
                <td className="l">{g.noShow ? <span className="bad">No-show</span>
                  : g.diff == null ? <span className="muted">first match</span>
                  : <span className={g.flag === 'up' ? 'ok' : g.flag === 'down' ? 'bad' : 'muted'}>{g.diff > 0 ? '+' : ''}{fmt(g.diff)}{g.broke ? ' · broke down' : ''}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
