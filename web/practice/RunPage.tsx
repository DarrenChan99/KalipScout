'use client';
// One practice run's breakdown (spec 013, US2/US3): a finding in words, KPIs against the previous five runs of the
// same match type, every ball on the match timeline, and the pace race against the best earlier run.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { MATCH_END, TIMING, derive, f1, fmt, quantile, stats, type Derived, type Stats } from '@/scout/lib/practice';
import { remove, upsert, useScout, type PracticeEntry } from '@/scout/lib/store';
import { I } from './bits';
import { PaceChart, ShotTimeline } from './Charts';
import { useTeamSync } from './useTeamSync';

export interface Run { e: PracticeEntry; d: Derived; s: Stats }
export const toRun = (e: PracticeEntry): Run => { const d = derive(e.taps); return { e, d, s: stats(d, TIMING[e.type].start) }; };
export const usePractice = () => {
  const { entries } = useScout();
  return useMemo(() => entries.filter((e): e is PracticeEntry => e.kind === 'practice').sort((a, b) => a.started - b.started).map(toRun), [entries]);
};
export const spread = (s: Stats) => s.spread;
export const when = (ms: number) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const pct = (v: number | null) => (v == null ? '–' : `${Math.round(v * 100)}%`);
export const describe = (e: PracticeEntry) =>
  [TIMING[e.type].label, e.session === 'scrim' ? 'Scrim' : 'Practice', e.driver, e.volt != null ? `${e.volt} V` : ''].filter(Boolean).join(' · ');

function Delta({ v, base: r, lowGood, dp = 1, unit = '' }: { v: number | null; base: number | null; lowGood?: boolean; dp?: number; unit?: string }) {
  if (v == null || r == null) return null;
  const dd = v - r;
  if (Math.abs(dd) < 10 ** -dp / 2) return <em className="eq">=</em>;
  return <em className={(lowGood ? dd < 0 : dd > 0) ? 'up' : 'dn'}>{dd > 0 ? '▲' : '▼'}{Math.abs(dd).toFixed(dp)}{unit}</em>;
}

export function RunPage({ id }: { id: string }) {
  useTeamSync();
  const router = useRouter();
  const runs = usePractice();
  const i = runs.findIndex((r) => r.e.id === id);
  const [tab, setTab] = useState<'time' | 'pace'>('time');
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);

  if (i < 0) {
    return (
      <div className="pr"><div className="panel" style={{ maxWidth: 480 }}>
        <div className="find">Run not found</div>
        <p className="sub">It may have been deleted, or it hasn&apos;t synced to this device yet.</p>
        <Link className="btn" href="/space/practice" style={{ alignSelf: 'flex-start' }}>← Practice runs</Link>
      </div></div>
    );
  }

  const cur = runs[i], { e, d, s } = cur, start = TIMING[e.type].start;
  const same = runs.filter((r) => r.e.type === e.type && r.e.id !== e.id);
  const past = same.filter((r) => r.e.started < e.started).slice(-5);
  const pm = (f: (s: Stats) => number | null) => quantile(past.map((r) => f(r.s)).filter((v): v is number => v != null), 0.5);
  const best = same.length ? same.reduce((a, r) => (r.s.made > a.s.made ? r : a)) : null;
  const span = TIMING[e.type].end ?? Math.max(60, Math.ceil((e.dur + 5) / 30) * 30);
  const ps = pm(spread);

  const finding = !s.vols ? `${e.name}: no volleys logged`
    : `${e.name}: ${s.tips} tip${s.tips === 1 ? '' : 's'}, a volley every ${f1(s.med)}${s.spread != null && ps != null && s.spread < ps ? ', steadier than usual' : ''}`;
  const kp: [string, string, React.ReactNode][] = [
    [String(s.tips), 'tips', <Delta key="t" v={s.tips} base={pm((x) => x.tips)} dp={0} />],
    [f1(s.med), 'between volleys', <Delta key="m" v={s.med} base={pm((x) => x.med)} lowGood unit="s" />],
    [s.spread == null ? '–' : `±${s.spread.toFixed(1)}s`, 'spread', <Delta key="s" v={s.spread} base={ps} lowGood unit="s" />],
    [pct(s.acc), `accuracy ${s.made}/${s.shot}`, <Delta key="a" v={s.acc == null ? null : s.acc * 100} base={(() => { const a = pm((x) => x.acc); return a == null ? null : a * 100; })()} dp={0} />],
    [s.bpv == null ? '–' : s.bpv.toFixed(1), 'made per volley', <Delta key="b" v={s.bpv} base={pm((x) => x.bpv)} />],
  ];
  const at = (r: typeof cur, t: number) => r.d.V.reduce((a, v) => a + (v.t <= t ? v.made : 0), 0);
  const lead = best ? at(cur, MATCH_END - 60) - at(best, MATCH_END - 60) : 0;
  const rename = (name: string) => { name = name.trim(); if (name && name !== e.name) upsert({ ...e, name, at: Date.now() }); setEditing(false); };

  return (
    <div className="pr" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Link href="/space/practice" className="back" style={{ flex: 1 }}>← Practice runs</Link>
        <button type="button" className="btn sm" onClick={() => setEditing(true)}>{I.pen} Rename</button>
        {confirm
          ? <><button type="button" className="btn sm" onClick={() => setConfirm(false)}>Keep</button>
              <button type="button" className="btn sm dz" onClick={() => { remove(e.id); router.push('/space/practice'); }}>Delete {e.name}?</button></>
          : <button type="button" className="btn sm" onClick={() => setConfirm(true)} aria-label="Delete run">{I.bin}</button>}
        <Link href="/space/practice/new" className="btn sm pri">New run</Link>
      </div>
      <section className="panel" aria-label="Run breakdown">
        <div>
          {editing
            ? <label className="field" style={{ maxWidth: 320 }}><input autoFocus defaultValue={e.name} aria-label="Run name" maxLength={40} style={{ fontFamily: 'var(--font-display)' }}
                onBlur={(x) => rename(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter') x.currentTarget.blur(); if (x.key === 'Escape') setEditing(false); }} /></label>
            : <h1 className="find">{tab === 'pace' && best && s.vols ? `${e.name} scored ${s.made} balls, ${s.made >= best.s.made ? `${s.made - best.s.made} more than` : 'behind'} your best (${best.e.name})` : finding}</h1>}
          <p className="sub">{when(e.started)} · {describe(e)} · {fmt(e.dur)} · {s.vols} volleys{s.short ? ` (${s.short} short)` : ''}, {s.made}/{s.shot} made</p>
        </div>
        <div className="kpis">{kp.map(([b, l, dl]) => <div key={l}><b className="pn">{b}{dl}</b><span>{l}</span></div>)}</div>
        {e.type !== 'free' && (
          <div className="tabs" role="tablist">
            <button type="button" role="tab" className="tab" aria-selected={tab === 'time'} onClick={() => setTab('time')}>Timeline</button>
            <button type="button" role="tab" className="tab" aria-selected={tab === 'pace'} onClick={() => setTab('pace')}>Compare</button>
          </div>
        )}
        {tab === 'time' || e.type === 'free' ? (
          <>
            <ShotTimeline d={d} from={start} span={span} timed={e.type !== 'free'} />
            <div className="leg">
              <span><i style={{ background: 'var(--data)' }} />made</span><span><i style={{ border: '2px solid var(--bad)' }} />missed</span>
              <span><i style={{ background: 'var(--neu)' }} />short volley</span>
              <span><i style={{ background: '#2A2440', borderRadius: 3 }} />tip to tip, seconds on top</span>
              <span><i style={{ background: 'var(--bad)', height: 3, borderRadius: 0 }} />long gap</span>
            </div>
            {s.cyc.length > 0 && <p className="sub">Tip to tip: <span className="pn">{s.cyc.map((c) => c.toFixed(1)).join(' · ')}</span> s{s.cmed != null ? <> · median <b className="pn" style={{ color: 'var(--tx)' }}>{f1(s.cmed)}</b></> : null}</p>}
          </>
        ) : (
          <>
            <PaceChart cur={{ name: e.name, d, made: s.made }} best={best && { name: best.e.name, d: best.d, made: best.s.made }}
              others={same.filter((r) => r !== best).slice(-8).map((r) => ({ name: r.e.name, d: r.d, made: r.s.made }))} />
            <div className="leg">
              <span><i style={{ background: 'var(--pri)', height: 3, borderRadius: 0 }} />{e.name}</span>
              {best && <span><i style={{ borderTop: '2px dashed var(--sec)', height: 0, borderRadius: 0 }} />{best.e.name} (best)</span>}
              <span><i style={{ background: '#3A3A44', height: 2, borderRadius: 0 }} />other {TIMING[e.type].label.toLowerCase()} runs</span>
            </div>
            {best && <p className="sub">{lead >= 0 ? 'Ahead' : 'Behind'} by {Math.abs(lead)} at 1:00 left · {s.tips} tips vs {best.s.tips}</p>}
            {!best && <p className="sub">Log another {TIMING[e.type].label.toLowerCase()} run to race against it.</p>}
          </>
        )}
        <p className="sub">▲▼ against the median of your previous five {TIMING[e.type].label.toLowerCase()} runs{past.length ? ` (${past.length} so far)` : ' (none yet)'}</p>
      </section>
    </div>
  );
}
