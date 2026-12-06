import { fmt, sosWord, type Model } from '../lib/model';
import type { ScoutSummary } from '../lib/store';
import { Card, Empty, Spark } from '../components/ui';
import { MatchTable } from './MatchTable';

export function TeamPage({ model, num, scout }: { model: Model; num: number; scout?: ScoutSummary }) {
  const t = model.teams.get(num);
  if (!t) return <Card><Empty>Team {num} isn't at this event.</Empty></Card>;
  const matches = model.matches.filter((m) => m.red.includes(num) || m.blue.includes(num));
  return (
    <>
      <Card className="team-card">
        <div className="team-top">
          <div>
            <h2 className="big">{t.num} <span>{t.name}</span></h2>
            <p className="muted">{model.ev.name}</p>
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
              {scout?.sepa && <span data-tip={`From ${scout.n} scouted match${scout.n > 1 ? 'es' : ''}: auto ${fmt(scout.sepa.auto)}, teleop ${fmt(scout.sepa.tele)}, endgame ${fmt(scout.sepa.eg)}`}>Scout EPA <b className="scoutval">{fmt(scout.sepa.tot)}</b></span>}
            </div>
          </div>
        </div>
        {matches.length ? <MatchTable model={model} matches={matches} focus={num} /> : <Empty>No matches scheduled yet.</Empty>}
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
                <dl className="kv">
                  <dt>Driving</dt><dd>{scout.driving ? `${fmt(scout.driving)} / 5` : '–'}</dd>
                  <dt>Defense</dt><dd>{scout.defense ? `${fmt(scout.defense)} / 5` : '–'}</dd>
                  <dt>Reliability</dt><dd>{Math.round(scout.reliability * 100)}%</dd>
                </dl>
              </div>
            )}
            {scout.pit && (
              <div>
                <h3>Pit report</h3>
                <dl className="kv">
                  <dt>Drivetrain</dt><dd>{scout.pit.drive || '–'}</dd>
                  <dt>Cycle time</dt><dd>{scout.pit.cycle ? `${scout.pit.cycle}s` : '–'}</dd>
                </dl>
                {scout.pit.caps.length > 0 && <p className="chips">{scout.pit.caps.map((c) => <span key={c}>{c}</span>)}</p>}
                {scout.pit.autos && <p><b>Autos:</b> {scout.pit.autos}</p>}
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
