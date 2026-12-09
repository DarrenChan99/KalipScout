// Registered teams from norcalftc.org (via /api/norcal), matched onto FTCScout's NorCal events.
import type { NorcalData, NorcalEvent } from '../../server/norcal';
export type { NorcalEvent };

const KEY = 'ftcscout:norcal';
const FRESH = 30 * 60_000;
let inflight: Promise<NorcalData | null> | null = null;

export const isNorcal = (code: string) => code.toUpperCase().startsWith('USCANO');

export function cachedNorcal(): NorcalData | null {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}

/** Fetches unless the cached copy is fresh. Resolves null if the app's server route isn't available. */
export function loadNorcal(force = false): Promise<NorcalData | null> {
  const c = cachedNorcal();
  if (!force && c && Date.now() - c.at < FRESH) return Promise.resolve(c);
  inflight ??= fetch('/api/norcal')
    .then((r) => (r.ok ? r.json() : null))
    .then((d: NorcalData | null) => {
      if (d?.events) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* ignore */ } return d; }
      return c;
    })
    .catch(() => c)
    .finally(() => { inflight = null; });
  return inflight;
}

// Longest names first so "East Bay Hills" wins over "East Bay".
const LEAGUES: [RegExp, string][] = [
  [/east bay hills/i, 'EBH'], [/central valley/i, 'CV'], [/north ?east/i, 'NE'], [/peninsula/i, 'PN'],
  [/south bay/i, 'SB'], [/tri ?cities/i, 'TC'], [/east bay/i, 'EB'],
];
const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((w) => w.length > 2 && !['the', 'school', 'high', 'qualifier', 'norcal'].includes(w)));
const dayDiff = (a: string, b: string) => Math.abs(new Date(`${a}T12:00:00`).getTime() - new Date(`${b}T12:00:00`).getTime()) / 864e5;

export interface FtcLike { code: string; name: string; start: string; type: string; city?: string | null }

/**
 * Pairs NorCal listings with FTCScout events. The two sites name events differently
 * ("TPS #2" is FTCScout's "San Jose #4 QT"), so qualifiers match on date and place,
 * league tournaments on the league code (USCANOPNLT …). Returns code → NorCal event, and the leftovers.
 */
export function matchNorcal(ftc: FtcLike[], nc: NorcalEvent[]) {
  const out = new Map<string, NorcalEvent>();
  const pool = ftc.filter((e) => isNorcal(e.code));
  const unmatched: NorcalEvent[] = [];
  for (const n of nc) {
    if (!n.capacity) continue;
    let hit: FtcLike | undefined;
    if (/league tournament/i.test(n.name)) {
      const abbr = LEAGUES.find(([re]) => re.test(n.name))?.[1];
      hit = abbr ? pool.find((e) => e.code.toUpperCase() === `USCANO${abbr}LT` && !out.has(e.code)) : undefined;
    } else {
      const mine = words(`${n.name} ${n.location}`);
      let best = -1;
      for (const e of pool) {
        if (out.has(e.code) || e.type !== 'Qualifier') continue;
        const dd = dayDiff(e.start, n.date);
        if (dd > 1) continue;
        const theirs = words(`${e.name} ${e.city ?? ''}`);
        const score = (dd === 0 ? 3 : 0) + [...mine].filter((w) => theirs.has(w)).length;
        if (score > best) { best = score; hit = e; }
      }
    }
    if (hit) out.set(hit.code, n); else unmatched.push(n);
  }
  return { byCode: out, unmatched };
}

/** The NorCal listing for one FTCScout event, scored the same way as matchNorcal. */
export function norcalFor(e: FtcLike, nc: NorcalEvent[]): NorcalEvent | undefined {
  if (!isNorcal(e.code)) return undefined;
  const lt = e.code.toUpperCase().match(/^USCANO([A-Z]+)LT$/)?.[1];
  if (lt) return nc.find((n) => /league tournament/i.test(n.name) && LEAGUES.find(([re]) => re.test(n.name))?.[1] === lt);
  if (e.type !== 'Qualifier') return undefined;
  const theirs = words(`${e.name} ${e.city ?? ''}`);
  let best: NorcalEvent | undefined, top = -1;
  for (const n of nc) {
    if (!n.capacity || /league tournament/i.test(n.name)) continue;
    const dd = dayDiff(e.start, n.date);
    if (dd > 1) continue;
    const score = (dd === 0 ? 3 : 0) + [...words(`${n.name} ${n.location}`)].filter((w) => theirs.has(w)).length;
    if (score > top) { top = score; best = n; }
  }
  return best;
}
