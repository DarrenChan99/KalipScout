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

  return (
    <Card>
      <div className="card-head">
        <h2>Data check</h2>
        <p className="muted">Scouted alliance totals vs FIRST's official scores (no penalties). Off by more than 25% (or 10 points) is flagged.</p>
      </div>
      <p className="small">
        {full.length} alliances fully scouted
        {avgErr != null && <> · average gap <b>{avgErr.toFixed(1)}</b> points · <b>{full.filter(flagged).length}</b> flagged</>}.
        Some points are alliance-wide and not on the robot form, so scouted totals usually run a little low.
      </p>
      {!rows.length ? <Empty>No scouted matches have official scores yet.</Empty> : (
        <div className="scroll">
          <table className="rk">
            <thead><tr><th className="l">Match</th><th className="l">Alliance</th><th>Scouted</th><th>Official</th><th>Gap</th><th className="l">Scouts</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.match + r.alliance} className={flagged(r) ? 'flag' : ''}>
                  <td className="l">{r.match}</td>
                  <td className="l">{r.teams.map((t) => <TeamNum key={t} model={model} num={t} color={r.alliance === 'Red' ? 'red' : 'blue'} />)}</td>
                  <td>{r.scouted}{!r.full && <span className="muted" data-tip="Only one robot on this alliance was scouted"> (1 of 2)</span>}</td>
                  <td>{r.official}</td>
                  <td className={flagged(r) ? 'bad' : ''}>{r.full ? (r.scouted - r.official > 0 ? '+' : '') + (r.scouted - r.official) : '–'}</td>
                  <td className="l muted">{r.scouts.join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
