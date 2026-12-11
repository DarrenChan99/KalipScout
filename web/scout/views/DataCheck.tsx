import { useMemo } from 'react';
import type { Model } from '../lib/model';
import { entryPoints, type Entry, type MatchEntry } from '../lib/store';
import { Card, Empty, TeamNum } from '../components/ui';

/** Compares what scouts recorded with the official alliance score, to catch scouting mistakes. */
export function DataCheck({ model, entries }: { model: Model; entries: Entry[] }) {
  const rows = useMemo(() => {
    const ms = entries.filter((e): e is MatchEntry => e.kind === 'match' && e.event === model.ev.code && e.season === model.ev.season);
    const out: { match: string; alliance: 'Red' | 'Blue'; teams: number[]; scouted: number; official: number; full: boolean; scouts: string[] }[] = [];
    for (const m of model.matches) {
      if (!m.played || !m.raw.scores) continue;
      for (const a of ['Red', 'Blue'] as const) {
        const es = ms.filter((e) => e.match === m.short && e.alliance === a);
        if (!es.length) continue;
        const teams = a === 'Red' ? m.red : m.blue;
        // Newest entry per robot only
        const per = new Map<number, MatchEntry>();
        for (const e of es) if (!per.has(e.team) || per.get(e.team)!.at < e.at) per.set(e.team, e);
        const scouted = [...per.values()].reduce((s, e) => s + entryPoints(e).tot, 0);
        const official = (a === 'Red' ? m.raw.scores.red : m.raw.scores.blue).np;
        out.push({ match: m.short, alliance: a, teams, scouted, official, full: teams.every((t) => per.has(t)), scouts: [...new Set([...per.values()].map((e) => e.scout || 'anon'))] });
      }
    }
    return out;
  }, [model, entries]);

  const full = rows.filter((r) => r.full);
  const flagged = (r: (typeof rows)[0]) => r.full && Math.abs(r.scouted - r.official) > Math.max(10, r.official * 0.25);
  const avgErr = full.length ? full.reduce((a, r) => a + Math.abs(r.scouted - r.official), 0) / full.length : null;

  const nFlag = full.filter(flagged).length;
  return (
    <Card className="flush">
      <div className="card-head pad dc-head">
        <div>
          <h2>Data check</h2>
          <p className="muted">Scouted alliance totals vs FIRST's official scores (no penalties). Off by more than 25% (or 10 points) is flagged. Some points are alliance-wide and not on the robot form, so scouted totals usually run a little low.</p>
        </div>
        <div className="dc-tiles">
          <div className="tile"><div className="lbl">Fully scouted</div><div className="num dcval">{full.length}</div><small>alliances</small></div>
          <div className="tile"><div className="lbl">Average gap</div><div className="num dcval">{avgErr != null ? avgErr.toFixed(1) : '–'}</div><small>points</small></div>
          <div className={`tile ${nFlag ? 'flagged' : ''}`}><div className="lbl">Flagged</div><div className="num dcval">{nFlag}</div><small>to re-check</small></div>
        </div>
      </div>
      {!rows.length ? <Empty>No scouted matches have official scores yet.</Empty> : (
        <div className="scroll">
          <table className="rk dc">
            <thead><tr><th className="l">Match</th><th className="l">Alliance</th><th>Scouted</th><th>Official</th><th className="l">Gap · scouted − official</th><th className="l">Scouts</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const gap = r.scouted - r.official, fl = flagged(r);
                return (
                  <tr key={r.match + r.alliance} className={fl ? 'flag' : ''}>
                    <td className="l num">{r.match}</td>
                    <td className="l">{r.teams.map((t) => <TeamNum key={t} model={model} num={t} color={r.alliance === 'Red' ? 'red' : 'blue'} />)}</td>
                    <td><b className="num">{r.scouted}</b>{!r.full && <span className="muted" data-tip="Only one robot on this alliance was scouted"> (1 of 2)</span>}</td>
                    <td className="num muted">{r.official}</td>
                    <td className="l">{r.full ? (
                      <span className="gapcell">
                        <span className="gapbar" role="img" aria-label={`Gap ${gap}`}><i className="mid" /><i className={`fill ${fl ? 'bad' : ''}`} style={{ left: gap >= 0 ? '50%' : `${50 - Math.min(50, Math.abs(gap))}%`, width: `${Math.min(50, Math.abs(gap))}%` }} /></span>
                        <b className={`num ${fl ? 'bad' : ''}`}>{gap > 0 ? '+' : ''}{gap}</b>
                        {fl && <span className="checkpill">Check</span>}
                      </span>
                    ) : '–'}</td>
                    <td className="l muted">{r.scouts.join(', ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="label pad foot">Bars right of the line: scouts counted more than FIRST did.</p>
    </Card>
  );
}
