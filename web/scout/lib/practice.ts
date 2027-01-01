// Practice runs (spec 013): raw taps in, volleys / tips / cycles / stats out. Pure, so it's tested by node --test
// (tests/practice.test.ts) and vision shots can be fed through derive() later.
import { AUTO_END, MATCH_END, TELEOP_START } from '../../lib/game.ts';

/** [match seconds, kind]: m made, x missed, e end the volley (Enter), t tip by hand, u undo the last auto tip (older runs only). */
export type Tap = [number, 'm' | 'x' | 'e' | 't' | 'u'];
export type RunType = 'full' | 'auto' | 'tele' | 'free';

export const GAP = 3; // s: manual tip this soon after an auto tip is the same tip; also ends a volley when Enter is forgotten
export const TIP_BALLS = 8; // made balls that usually flip the hive; logged a tip by itself in older runs
export const SHORT = 3; // a volley with fewer shots than this is kept but left out of medians
export const LEAD = 3.1; // s of countdown before a timed run starts
export { AUTO_END, MATCH_END, TELEOP_START };

export const TIMING: Record<RunType, { label: string; len: string; start: number; end: number | null }> = {
  full: { label: 'Full', len: '2:30', start: 0, end: MATCH_END },
  auto: { label: 'Auto', len: '0:30', start: 0, end: AUTO_END },
  tele: { label: 'Teleop', len: '2:00', start: TELEOP_START, end: MATCH_END },
  free: { label: 'Free', len: 'no clock', start: 0, end: null },
};

export interface Volley { t: number; last: number; made: number; miss: number; shot: number; short: boolean; seq: boolean[] }
export interface Tip { t: number; auto: boolean }
export interface Derived { V: Volley[]; T: Tip[]; cnt: number; open: Volley | null }
export interface Gap { g: number; a: number; b: number; short: boolean }
export interface Stats {
  vols: number; short: number; made: number; shot: number; acc: number | null; bpv: number | null;
  gaps: Gap[]; med: number | null; q1: number | null; q3: number | null; spread: number | null;
  tips: number; cyc: number[]; cmed: number | null;
}

/** Volleys and tips from taps. A volley ends on an 'e' tap (Enter) or, as a fallback for a forgotten Enter, after
 *  more than GAP s without a shot. `now` (match s) applies the same GAP to the last volley; without it, a run with
 *  'e' taps keeps its last volley open until Enter (old runs without 'e' close it). `auto`: also log a tip at every
 *  TIP_BALLS made, as runs saved before tips were counted by hand did; without it only 't' taps are tips. */
export function derive(taps: readonly Tap[], now?: number, ended = taps.some((x) => x[1] === 'e'), auto = true): Derived {
  const V: Volley[] = [], T: Tip[] = [];
  let open: Volley | null = null, cnt = 0, closed = false;
  for (const [t, k] of taps) {
    if (k === 'e') closed = true;
    else if (k === 'm' || k === 'x') {
      if (!open || closed || t - open.last > GAP) V.push((open = { t, last: t, made: 0, miss: 0, shot: 0, short: true, seq: [] }));
      closed = false;
      open.last = t;
      open.seq.push(k === 'm');
      open.shot++;
      open.short = open.shot < SHORT;
      if (k === 'x') open.miss++;
      else {
        open.made++;
        if (++cnt >= TIP_BALLS && auto) { T.push({ t, auto: true }); cnt = 0; }
      }
    } else if (k === 't') {
      const l = T[T.length - 1];
      if (!(l?.auto && t - l.t < GAP)) T.push({ t, auto: false });
      cnt = 0;
    } else if (T[T.length - 1]?.auto) { T.pop(); cnt += TIP_BALLS; }
  }
  return { V, T, cnt, open: open && !closed && (now != null ? now - open.last <= GAP : ended) ? open : null };
}

export function quantile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * p, lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
}

const crosses = (a: number, b: number) => a < AUTO_END && b >= TELEOP_START;

/** `start`: when the run began (0, or 38 for teleop-only), so the first cycle is measured from it. */
export function stats(d: Derived, start = 0): Stats {
  const { V, T } = d, gaps: Gap[] = [];
  for (let i = 0; i < V.length - 1; i++)
    if (!crosses(V[i].t, V[i + 1].t)) gaps.push({ g: V[i + 1].t - V[i].t, a: V[i].t, b: V[i + 1].t, short: V[i].short });
  const good = gaps.filter((g) => !g.short).map((g) => g.g), full = V.filter((v) => !v.short);
  const made = V.reduce((a, v) => a + v.made, 0), shot = V.reduce((a, v) => a + v.shot, 0);
  const q1 = quantile(good, 0.25), q3 = quantile(good, 0.75);
  const cyc = T.map((t, i) => t.t - (i ? T[i - 1].t : start));
  return {
    vols: V.length, short: V.length - full.length, made, shot, acc: shot ? made / shot : null,
    bpv: full.length ? full.reduce((a, v) => a + v.made, 0) / full.length : null,
    gaps, med: quantile(good, 0.5), q1, q3, spread: q1 != null && q3 != null ? (q3 - q1) / 2 : null,
    tips: T.length, cyc, cmed: quantile(cyc, 0.5),
  };
}

/** Delete key: drop the last shot call and reopen its volley (removes any 'e' after it) so it can be fixed and re-ended. */
export function dropShot(taps: readonly Tap[]): Tap[] {
  let i = taps.length - 1;
  while (i >= 0 && taps[i][1] !== 'm' && taps[i][1] !== 'x') i--;
  return i < 0 ? [...taps] : taps.filter((x, j) => j < i || (j > i && x[1] !== 'e'));
}

/** Trailing volley gaps within 15% of the run's median gap ("on pace ×N"). 0 until there are 3 gaps. */
export function streak(d: Derived): number {
  const g: number[] = [];
  for (let i = 1; i < d.V.length; i++) if (!d.V[i - 1].short && !crosses(d.V[i - 1].t, d.V[i].t)) g.push(d.V[i].t - d.V[i - 1].t);
  if (g.length < 3) return 0;
  const m = quantile(g, 0.5)!;
  let n = 0;
  for (let i = g.length - 1; i >= 0 && Math.abs(g[i] - m) <= m * 0.15; i--) n++;
  return n;
}

/** Drivers from earlier practice runs, most recently used first. */
export function drivers(entries: readonly { kind: string; at: number; driver?: string }[]): string[] {
  const seen = new Map<string, number>();
  for (const e of entries) if (e.kind === 'practice' && e.driver?.trim()) seen.set(e.driver.trim(), Math.max(seen.get(e.driver.trim()) ?? 0, e.at));
  return [...seen].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

export const fmt = (s: number) => { s = Math.max(0, s); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
export const f1 = (s: number | null | undefined) => (s == null ? '–' : `${s.toFixed(1)}s`);
