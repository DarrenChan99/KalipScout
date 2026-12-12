import { useMemo, useState } from 'react';
import { fmt, phi, type Model, type TeamRow } from '../lib/model';
import { savePick, usePick, type Picklist as PL, type ScoutSummary } from '../lib/store';
import { Card, Empty, TeamNum } from '../components/ui';
import { Select } from '../components/Select';
import { CommentsButton, TeamComments } from './Comments';

const METRICS: { k: string; label: string; get: (t: TeamRow, s?: ScoutSummary) => number | null }[] = [
  { k: 'epa', label: 'Match EPA', get: (t) => t.epa.tot },
  { k: 'sepa', label: 'Scout EPA', get: (_t, s) => s?.sepa?.tot ?? null },
  { k: 'auto', label: 'Auto EPA', get: (t) => t.epa.auto },
  { k: 'tele', label: 'Teleop EPA', get: (t) => t.epa.tele },
  { k: 'eg', label: 'Endgame EPA', get: (t) => t.epa.eg },
  { k: 'rel', label: 'Reliability (scouted)', get: (_t, s) => (s?.n ? s.reliability : null) },
  { k: 'drive', label: 'Driving (scouted)', get: (_t, s) => s?.driving ?? null },
  { k: 'def', label: 'Defense (scouted)', get: (_t, s) => s?.defense ?? null },
];

export function Picklist({ model, scout }: { model: Model; scout: Map<number, ScoutSummary> }) {
  const { season, code } = model.ev;
  const p = usePick(season, code);
  const update = (f: (x: PL) => PL) => savePick(season, code, f(p));
  const [drag, setDrag] = useState<number | null>(null);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const flip = (n: number) => setOpen((o) => { const x = new Set(o); if (x.has(n)) x.delete(n); else x.add(n); return x; });

  // Score: weighted average of each metric scaled 0..1 across the event. Missing scouting counts as middle (0.5).
  const scored = useMemo(() => {
    const ranges = METRICS.map((m) => {
      const v = model.rows.map((t) => m.get(t, scout.get(t.num))).filter((x): x is number => x != null);
      return { lo: Math.min(...v), hi: Math.max(...v) };
    });
    const wsum = METRICS.reduce((a, m) => a + (p.weights[m.k] ?? 0), 0) || 1;
    return new Map(model.rows.map((t) => {
      let s = 0;
      METRICS.forEach((m, i) => {
        const v = m.get(t, scout.get(t.num)), r = ranges[i];
        const n = v == null || !isFinite(r.lo) || r.hi === r.lo ? 0.5 : (v - r.lo) / (r.hi - r.lo);
        s += n * (p.weights[m.k] ?? 0);
      });
      return [t.num, (s / wsum) * 100];
    }));
  }, [model, scout, p.weights]);

  const us = p.us != null ? model.teams.get(p.us) : undefined;
  const order = useMemo(() => {
    const byScore = model.rows.map((t) => t.num).filter((n) => n !== p.us).sort((a, b) => scored.get(b)! - scored.get(a)!);
    if (!p.order) return byScore;
    const known = p.order.filter((n) => byScore.includes(n));
    return [...known, ...byScore.filter((n) => !known.includes(n))];
  }, [model, scored, p.order, p.us]);

  // How strong we'd be together: predicted alliance score and win chance vs an average alliance.
  const avg = model.rows.reduce((a, t) => a + t.epa.tot, 0) / (model.rows.length || 1);
  const withUs = (t: TeamRow) => {
    if (!us) return null;
    const sum = us.epa.tot + t.epa.tot;
    return { sum, p: phi((sum - 2 * avg) / (model.sigma * Math.SQRT2)) };
  };

  const move = (from: number, to: number) => update((x) => {
    const o = [...order];
    const [n] = o.splice(from, 1);
    o.splice(to, 0, n);
    return { ...x, order: o };
  });

  if (!model.rows.length) return <Card><Empty>No teams yet.</Empty></Card>;
  return (
    <>
      <Card>
        <div className="card-head">
          <div className="headleft"><h2>Picklist</h2><span className="muted">What matters in a partner? Drag the weights.</span></div>
          <label className="inline">Our team
            <Select value={p.us ?? ''} onChange={(e) => update((x) => ({ ...x, us: e.target.value ? +e.target.value : null }))}>
              <option value="">Choose…</option>
              {[...model.rows].sort((a, b) => a.num - b.num).map((t) => <option key={t.num} value={t.num}>{t.num} {t.name}</option>)}
            </Select>
          </label>
        </div>
        <div className="weights">
          {METRICS.map((m) => (
            <label key={m.k} className="weight">
              <span>{m.label} <b>{p.weights[m.k] ?? 0}</b></span>
              <input type="range" min={0} max={10} value={p.weights[m.k] ?? 0}
                onChange={(e) => update((x) => ({ ...x, weights: { ...x.weights, [m.k]: +e.target.value } }))} />
            </label>
          ))}
        </div>
        <p className="muted small">Scores rescale each stat from worst (0) to best (1) at this event, then weight them. Teams nobody scouted get a middle value for scouted stats.</p>
      </Card>
      <Card>
        <div className="card-head">
          <p className="muted">Drag rows (or use the arrows) to set your own order. Tap Picked or Declined during alliance selection.</p>
          {p.order && <button className="ghost" onClick={() => update((x) => ({ ...x, order: null }))}>Reset to score order</button>}
        </div>
        <ol className="pick">
          {order.map((n, i) => {
            const t = model.teams.get(n)!;
            const st = p.status[n];
            const w = withUs(t);
            const s = scout.get(n);
            return (
              <li key={n} className={`${st ?? ''} ${drag === i ? 'dragging' : ''}`} draggable
                onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
                onDragOver={(e) => { e.preventDefault(); if (drag != null && drag !== i) { move(drag, i); setDrag(i); } }}>
                <span className="grip" aria-hidden="true">⋮⋮</span>
                <span className="pos">{i + 1}</span>
                <span className="who"><TeamNum model={model} num={n} /> <span className="tname">{t.name}</span><CommentsButton s={s} open={open.has(n)} onClick={() => flip(n)} />{st && <span className={`pktag ${st}`}>{st === 'picked' ? 'PICKED' : 'DECLINED'}</span>}</span>
                <span className="score" data-tip="Picklist score (0–100) from your weights"><b className="num">{Math.round(scored.get(n)!)}</b><i><u style={{ width: `${Math.round(scored.get(n)!)}%` }} /></i></span>
                <span className="pkepa"><b className="epahl">{fmt(t.epa.tot)}</b><span className="muted">{s?.sepa ? <>scout <b className="num">{fmt(s.sepa.tot)}</b></> : null}<br />{s?.n ? `${s.n} scouted` : 'not scouted'}</span></span>
                {w ? <span className="muted" data-tip={`With ${us!.num}: ${Math.round(w.p * 100)}% to beat an average alliance`}>Together <b className="num">{Math.round(w.sum)}</b></span> : <span />}
                <span className="acts">
                  <button className="ghost small" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
                  <button className="ghost small" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(i, i + 1)}>↓</button>
                  {(['picked', 'declined'] as const).map((k) => (
                    <button key={k} className={`ghost small ${st === k ? 'on' : ''}`} aria-pressed={st === k}
                      onClick={() => update((x) => { const status = { ...x.status }; if (status[n] === k) delete status[n]; else status[n] = k; return { ...x, status }; })}>
                      {k === 'picked' ? 'Picked' : 'Declined'}
                    </button>
                  ))}
                </span>
                {open.has(n) && <div className="pkcmts"><TeamComments s={s} /></div>}
              </li>
            );
          })}
        </ol>
      </Card>
    </>
  );
}
