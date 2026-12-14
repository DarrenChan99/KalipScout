'use client';
// Practice runs report (spec 013, US3): every run newest first, its volleys as a strip, best values highlighted,
// filtered by driver / session. Rows open the run's breakdown.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TIMING, f1, type RunType } from '@/scout/lib/practice';
import { HiveArt, Seg } from './bits';
import { ShotStrip } from './Charts';
import { pct, usePractice, when, type Run } from './RunPage';
import { useTeamSync } from './useTeamSync';

export function List() {
  useTeamSync();
  const router = useRouter();
  const all = usePractice();
  const [driver, setDriver] = useState('');
  const [session, setSession] = useState<'all' | 'practice' | 'scrim'>('all');
  const [type, setType] = useState<'all' | RunType>('all');
  const drivers = [...new Set(all.map((r) => r.e.driver).filter(Boolean))];
  const runs = all.filter((r) => (!driver || r.e.driver === driver) && (session === 'all' || r.e.session === session) && (type === 'all' || r.e.type === type)).reverse();

  const header = (
    <header style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
      <div>
        <Link href="/space" className="back">← Team</Link>
        <h1 style={{ font: '800 44px/1 var(--font-display)', letterSpacing: '-.04em', marginTop: 10 }}>Practice</h1>
        <p className="sub" style={{ marginTop: 8 }}>Your team&apos;s practice runs. Only teammates can see them.</p>
      </div>
      <Link href="/space/practice/new" className="btn pri">New run</Link>
    </header>
  );

  if (!all.length) {
    return (
      <div className="pr" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {header}
        <section className="panel" style={{ alignItems: 'center', textAlign: 'center' }}>
          <HiveArt />
          <div className="find">No practice runs yet</div>
          <p className="sub" style={{ maxWidth: 380 }}>Start a run, tap MADE or MISSED for each ball, and see your volleys, tips and cycle times here.</p>
          <Link href="/space/practice/new" className="btn pri">Start your first run</Link>
        </section>
      </div>
    );
  }

  // Best per column among what's shown, within each match type (a 30 s auto run can't out-tip a full match).
  const best = (r: Run, k: 'tips' | 'med' | 'bpv' | 'acc') => {
    const vals = runs.filter((x) => x.e.type === r.e.type).map((x) => x.s[k]).filter((v): v is number => v != null);
    return vals.length > 1 && r.s[k] === (k === 'med' ? Math.min(...vals) : Math.max(...vals)) ? 'best' : '';
  };
  const MX = Math.max(22, ...runs.map((r) => r.s.q3 ?? 0));
  const rng = (r: Run) => r.s.q1 == null || r.s.q3 == null || r.s.med == null ? null : (
    <div className="rng" title={`middle half ${r.s.q1.toFixed(1)} to ${r.s.q3.toFixed(1)} s`}>
      <b style={{ left: `${(r.s.q1 / MX) * 100}%`, width: `${((r.s.q3 - r.s.q1) / MX) * 100}%` }} /><i style={{ left: `${(r.s.med / MX) * 100}%` }} />
    </div>
  );
  const span = (r: Run) => TIMING[r.e.type].end ?? Math.max(60, r.e.dur);
  const go = (r: Run) => router.push(`/space/practice/${r.e.id}`);

  return (
    <div className="pr" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {header}
      <section className="panel" aria-label="Practice runs">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px', maxWidth: 420 }}><Seg label="Match type" value={type} onChange={setType} opts={[['all', 'All'], ...(Object.keys(TIMING) as RunType[]).map((k): [RunType, string] => [k, TIMING[k].label])]} /></div>
          <div style={{ flex: '0 1 280px' }}><Seg label="Session" value={session} onChange={setSession} opts={[['all', 'All'], ['practice', 'Practice'], ['scrim', 'Scrim']]} /></div>
        </div>
        {drivers.length > 0 && (
          <div className="drv" role="group" aria-label="Driver">
            <button type="button" className="chipb" aria-pressed={!driver} onClick={() => setDriver('')}>All drivers</button>
            {drivers.map((n) => <button key={n} type="button" className="chipb" aria-pressed={driver === n} onClick={() => setDriver(driver === n ? '' : n)}>{n}</button>)}
          </div>
        )}
        {!runs.length ? <p className="sub">No runs match these filters.</p> : (
          <>
            <div className="scroll wide-only">
              <table className="rt">
                <thead><tr><th>Run</th><th style={{ width: '32%' }}>Volleys over the match</th><th>Tips</th><th>Between volleys <span className="pn" style={{ color: 'var(--lab)' }}>0–{Math.round(MX)}s</span></th><th>Made / volley</th><th>Accuracy</th></tr></thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.e.id} onClick={() => go(r)}>
                      <td className="nm"><Link href={`/space/practice/${r.e.id}`} onClick={(x) => x.stopPropagation()} style={{ textDecoration: 'none' }}><b>{r.e.name}</b></Link><span>{when(r.e.started)} · {TIMING[r.e.type].label}{r.e.driver ? ` · ${r.e.driver}` : ''}</span></td>
                      <td><ShotStrip d={r.d} name={r.e.name} span={span(r)} /></td>
                      <td className={`v ${best(r, 'tips')}`}>{r.s.tips}</td>
                      <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className={`v ${best(r, 'med')}`} style={{ width: 52 }}>{f1(r.s.med)}</span><div style={{ flex: 1 }}>{rng(r)}</div></div></td>
                      <td className={`v ${best(r, 'bpv')}`}>{r.s.bpv == null ? '–' : r.s.bpv.toFixed(1)}</td>
                      <td className={`v ${best(r, 'acc')}`}>{pct(r.s.acc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="cards narrow-only">
              {runs.map((r) => (
                <Link key={r.e.id} href={`/space/practice/${r.e.id}`} className="rc">
                  <div className="hd"><b>{r.e.name}</b><span className="sub">{when(r.e.started)} · {TIMING[r.e.type].label}</span></div>
                  <ShotStrip d={r.d} name={r.e.name} span={span(r)} />
                  <div className="ln">
                    <span><b className={best(r, 'tips')}>{r.s.tips}</b>tips</span>
                    <span><b className={best(r, 'med')}>{f1(r.s.med)}</b>gap</span>
                    <span><b>{r.s.spread == null ? '–' : `±${r.s.spread.toFixed(1)}`}</b>spread</span>
                    <span><b className={best(r, 'acc')}>{pct(r.s.acc)}</b>acc</span>
                  </div>
                </Link>
              ))}
            </div>
            <div className="leg">
              <span><i style={{ background: 'var(--data)', borderRadius: 2 }} />made</span><span><i style={{ background: 'var(--bad)', borderRadius: 2 }} />missed</span>
              <span><i style={{ background: 'var(--pri)', width: 2, borderRadius: 0 }} />tip</span>
              <span className="wide-only"><i style={{ background: 'var(--sel)', border: '1px solid var(--act)', borderRadius: 3, width: 18 }} />middle half of volley gaps, tick = median</span>
              <span><b className="best">green</b> = best of that match type</span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
