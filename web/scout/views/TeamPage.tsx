import { Swing } from '../components/charts';
import { fmt, sosWord, type Model } from '../lib/model';
import type { ScoutSummary } from '../lib/store';
import { Card, Empty, Spark } from '../components/ui';
import { MatchTable } from './MatchTable';

export function TeamPage({ model, num, scout, all }: { model: Model; num: number; scout?: ScoutSummary; all?: Map<number, ScoutSummary> }) {
  const t = model.teams.get(num);
  if (!t) return <Card><Empty>Team {num} isn't at this event.</Empty></Card>;
  const matches = model.matches.filter((m) => m.red.includes(num) || m.blue.includes(num));
  return (
    <>
      <Card className="team-card">
        <div className="team-top">
          <div>
            <h2 className="big">{t.num} <span>{t.name}</span></h2>
            <p className="muted">{model.ev.name} · <a className="histlink" href={`/teams/${t.num}`}>Team history →</a></p>
            <div className="team-spark"><Spark h={t.hist} /><span className="muted">EPA over the event</span></div>
          </div>
          <div className="statbox">
            <div><span>Rank</span><b>{t.rank ?? '–'}</b></div>
            <div><span>Record</span><b>{t.w}-{t.l}{t.t ? `-${t.t}` : ''}</b></div>
            <div><span>EPA</span><b className="badge">{fmt(t.epa.tot)}</b></div>
            <div className="statrow">
              <span>Auto <b>{fmt(t.epa.auto)}</b></span>
              <span>Teleop <b>{fmt(t.epa.tele)}</b></span>
              <span>Endgame <b>{fmt(t.epa.eg)}</b></span>
              <span>OPR <b>{fmt(t.opr)}</b></span>
              {t.sos != null && <span data-tip={`An average team would expect ${fmt(t.sosEW)} wins of ${t.sosN}`}>Schedule <b>{sosWord(t.sos)} {Math.round(t.sos * 100)}</b></span>}
              <span>EPA rank <b>{t.epaRank}</b></span>
              <span>Swing <b><Swing swing={t.swing} all={model.rows.map((r) => r.swing)} n={t.contrib.length} /></b></span>
              {scout?.sepa && <span data-tip={`From ${scout.n} scouted match${scout.n > 1 ? 'es' : ''}: auto ${fmt(scout.sepa.auto)}, teleop ${fmt(scout.sepa.tele)}, endgame ${fmt(scout.sepa.eg)}`}>Scout EPA <b className="scoutval">{fmt(scout.sepa.tot)}</b></span>}
            </div>
          </div>
        </div>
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
                {scout.pit.food && <p><b>If it were a food:</b> {scout.pit.food}</p>}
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
  return (
    <div className="wide">
      <h3>Contribution by match</h3>
      <p className="muted small">Points that score for the whole alliance (hive tips, bonuses) are split between the two robots by their share of the alliance's shots. Unscouted partners count at their scouting average.</p>
      <div className="scroll">
        <table className="rk">
          <thead><tr>
            <th className="l">Match</th><th>Own pts</th><th>Shots</th><th>Shot share</th><th>Credited</th><th>Contribution</th><th>Of alliance</th><th>Expected</th><th className="l">vs expected</th>
          </tr></thead>
          <tbody>
            {scout.games.map((g) => (
              <tr key={g.match} className={g.flag ? `flag-${g.flag}` : ''}>
                <td className="l"><b>{g.match}</b> <span className={g.alliance === 'Red' ? 'red' : 'blue'}>{g.alliance}</span></td>
                <td>{g.noShow ? '–' : g.direct}</td>
                <td>{g.noShow ? '–' : g.shots}</td>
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
