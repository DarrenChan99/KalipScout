// Season event list for one region, with each event's registered teams and their season stats from FTCScout.
import { gql } from './api';
import { tierOf, type Tier } from './sim';

export interface ListTeam { num: number; name: string }
export interface TeamStat {
  opr: number;            // this season's OPR, or the projection on this season's scale
  rank: number | null;    // world rank this season (null for projections)
  pct: number;            // percentile, 1 = best
  tier: Tier;
  proj?: string;          // set for projections: what they're based on
  parts?: { auto: number; tele: number; eg: number };
}
export interface ListEvent {
  code: string; name: string; start: string; end: string; type: string;
  city: string; stream: string | null; teams: ListTeam[];
  /** Teams came from norcalftc.org registration; link is set when FTCScout doesn't list the event at all. */
  norcal?: { url: string; registered: string; external?: boolean };
}
export interface EventList { season: number; region: string; at: number; active: number; events: ListEvent[] }

interface RawListEvent {
  code: string; name: string; start: string; end: string; type: string;
  location: { city?: string | null; state?: string | null } | null;
  liveStreamURL: string | null;
  teams: { teamNumber: number; team: { name: string } | null }[];
}

const Q = `query($s:Int!,$r:RegionOption!){
  active: activeTeamsCount(season:$s)
  eventsSearch(season:$s,region:$r,type:Competition,limit:1000){
    code name start end type liveStreamURL location{ city state }
    teams{ teamNumber team{ name } } } }`;

const key = (season: number, region: string) => `ftcscout:events:${season}:${region}`;

export function cachedList(season: number, region: string): EventList | null {
  try { return JSON.parse(localStorage.getItem(key(season, region)) || 'null'); } catch { return null; }
}

const inflight = new Map<string, Promise<EventList>>();

/** One request per region at a time; FTCScout turns away bursts of heavy queries, so retry once when it's busy. */
export function fetchList(season: number, region: string, onTick?: (s: number) => void): Promise<EventList> {
  const k = key(season, region);
  let p = inflight.get(k);
  if (!p) {
    p = load(season, region, onTick).catch(async (e) => {
      if (!/busy/i.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, 4000));
      return load(season, region, onTick);
    }).finally(() => inflight.delete(k));
    inflight.set(k, p);
  }
  return p;
}

async function load(season: number, region: string, onTick?: (s: number) => void): Promise<EventList> {
  const d = await gql<{ active: number; eventsSearch: RawListEvent[] }>(Q, { s: season, r: region }, onTick);
  const active = d.active || 1;
  const events = d.eventsSearch.map((e): ListEvent => ({
    code: e.code, name: e.name, start: e.start, end: e.end, type: e.type,
    city: [e.location?.city, e.location?.state].filter(Boolean).join(', '), stream: e.liveStreamURL || null,
    teams: e.teams.map((t) => ({ num: t.teamNumber, name: t.team?.name ?? '' })),
  }));
  const list = { season, region, at: Date.now(), active, events };
  // Keep the cache small: big regions can be several hundred KB
  try { localStorage.setItem(key(season, region), JSON.stringify(list)); }
  catch { try { Object.keys(localStorage).filter((k) => k.startsWith('ftcscout:events:')).forEach((k) => localStorage.removeItem(k)); localStorage.setItem(key(season, region), JSON.stringify(list)); } catch { /* still usable this session */ } }
  return list;
}

// Season stats come separately in small batches: asking for every team's stats inside the events query
// runs FTCScout out of database connections ("too many clients").
// Per team: this season's OPR (and parts) and rank, plus the two seasons before, and rookie year.
// [tot, rank, ranked, auto, dc, eg, rank-1, ranked-1, rank-2, ranked-2, rookieYear]
type Stat = (number | null)[];
const statKey = (season: number) => `ftcscout:qs2:${season}`;
const FRESH = 6 * 3600_000;

function readStats(season: number): { at: number; s: Record<number, Stat> } {
  try { localStorage.removeItem(`ftcscout:qs:${season}`); } catch { /* old format */ }
  try { return JSON.parse(localStorage.getItem(statKey(season)) || 'null') ?? { at: 0, s: {} }; } catch { return { at: 0, s: {} }; }
}

export function cachedStats(season: number, active: number) {
  return toStats(readStats(season).s, season, active);
}

/** One line about a team's strength, for tooltips. */
export function strengthLine(x: TeamStat) {
  return x.proj
    ? `Projected ${x.opr.toFixed(1)} this season (top ${Math.max(1, Math.round(100 * (1 - x.pct)))}%), from ${x.proj}`
    : `Season OPR ${x.opr.toFixed(1)} · #${x.rank} worldwide`;
}

// This season's OPR spread: OPR at fixed percentiles of every team-event this season, in one small request.
const SPREAD_AT = [0.999, 0.995, 0.99, 0.975, 0.95, 0.925, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15, 0.1, 0.05, 0.01];
type Spread = { at: number; p: [number, number][] }; // [percentile, OPR], best first
const spreadKey = (season: number) => `ftcscout:spread:${season}`;
async function loadSpread(season: number): Promise<Spread | null> {
  try { const c = JSON.parse(localStorage.getItem(spreadKey(season)) || 'null') as Spread | null; if (c && Date.now() - c.at < 12 * 3600_000) return c; } catch { /* refetch */ }
  const count = (await gql<{ r: { count: number } }>(`{ r: tepRecords(season:${season}, sortBy:"opr.totalPointsNp", sortDir: Desc, skip:0, take:1){ count } }`, {})).r.count;
  if (count < 50) return null;
  const q = `{ ${SPREAD_AT.map((p, i) => `p${i}: tepRecords(season:${season}, sortBy:"opr.totalPointsNp", sortDir: Desc, skip:${Math.min(count - 1, Math.round((1 - p) * count))}, take:1){ data { data { stats { ... on TeamEventStats${season} { opr { totalPointsNp } } } } } }`).join(' ')} }`;
  const d = await gql<Record<string, { data: { data: { stats: { opr?: { totalPointsNp: number } } | null } }[] }>>(q, {});
  const pts = SPREAD_AT.flatMap((p, i): [number, number][] => { const v = d[`p${i}`]?.data[0]?.data.stats?.opr?.totalPointsNp; return v == null ? [] : [[p, v]]; });
  if (pts.length < 10) return null;
  const sp = { at: Date.now(), p: pts };
  try { localStorage.setItem(spreadKey(season), JSON.stringify(sp)); } catch { /* ignore */ }
  return sp;
}
const readSpread = (season: number): Spread | null => { try { return JSON.parse(localStorage.getItem(spreadKey(season)) || 'null'); } catch { return null; } };

/** Inverse of the standard normal CDF (Acklam's approximation). */
function probit(p: number) {
  p = Math.min(Math.max(p, 1e-6), 1 - 1e-6);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155211304];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const dd = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const q0 = Math.min(p, 1 - p);
  if (q0 < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(q0));
    const x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((dd[0] * q + dd[1]) * q + dd[2]) * q + dd[3]) * q + 1);
    return p < 0.5 ? x : -x;
  }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
const ncdf = (z: number) => 0.5 * (1 + Math.sign(z) * Math.sqrt(1 - Math.exp(-2 * z * z / Math.PI))); // close enough for tiers

/** Percentile from a world rank: 1 is the best team, 0 the last. */
const pctOf = (rank: number, of: number) => 1 - (rank - 0.5) / Math.max(of, rank);

/**
 * Turns raw stats into one strength per team on this season's scale.
 * Teams with results this season use their real OPR. Teams without get a projection:
 * their percentile in past seasons (last season counts most), pulled toward average because teams
 * change a lot between seasons, then read off this season's actual OPR spread at that percentile.
 */
function toStats(raw: Record<number, Stat>, season: number, active: number) {
  const m = new Map<number, TeamStat | null>();
  const cur = Object.values(raw).filter((r) => r[0] != null);
  const sum = (i: number) => cur.reduce((a, r) => a + (r[i] ?? 0), 0);
  const tot = sum(0) || 1;
  const share = cur.length >= 5 && sum(3) + sum(4) + sum(5) > 0 ? { auto: sum(3) / tot, tele: sum(4) / tot, eg: sum(5) / tot } : { auto: 0.2, tele: 0.6, eg: 0.2 };
  // Percentile → this season's OPR: the season-wide spread, or failing that the teams loaded so far
  const sp = readSpread(season)?.p ?? (() => {
    const v = cur.map((r) => r[0]!).sort((a, b) => b - a);
    return v.length >= 10 ? v.map((x, i): [number, number] => [1 - (i + 0.5) / v.length, x]) : [];
  })();
  const at = (p: number) => {
    if (p >= sp[0][0]) return sp[0][1];
    for (let i = 1; i < sp.length; i++) {
      const [p1, v1] = sp[i - 1], [p2, v2] = sp[i];
      if (p >= p2) return v2 + ((v1 - v2) * (p - p2)) / (p1 - p2);
    }
    return sp[sp.length - 1][1];
  };
  for (const [n, r] of Object.entries(raw)) {
    const [v, rank, ranked, auto, dc, eg, r1, c1, r2, c2, rookie] = r;
    if (v != null && rank != null) {
      const pct = pctOf(rank, ranked ?? active);
      m.set(+n, { opr: v, rank, pct, tier: tierOf(100 * pct), parts: auto != null && dc != null && eg != null ? { auto, tele: dc, eg } : undefined });
      continue;
    }
    if (sp.length < 10) { m.set(+n, null); continue; } // too little this season to scale onto
    const p1 = r1 != null && c1 ? pctOf(r1, c1) : null, p2 = r2 != null && c2 ? pctOf(r2, c2) : null;
    let pct: number, basis: string;
    const past = [p1 != null && `${season - 1}: #${r1} of ${c1!.toLocaleString()}`, p2 != null && `${season - 2}: #${r2} of ${c2!.toLocaleString()}`].filter(Boolean).join(', ');
    // Pull toward average on a bell-curve scale: great teams stay great, middling ones drift to the middle
    const z1 = p1 != null ? probit(p1) : null, z2 = p2 != null ? probit(p2) : null;
    if (z1 != null && z2 != null) { pct = ncdf(0.8 * (0.7 * z1 + 0.3 * z2)); basis = past; }
    else if (z1 != null) { pct = ncdf(0.7 * z1); basis = past; }
    else if (z2 != null) { pct = ncdf(0.5 * z2); basis = `${past}; no results last season`; }
    else if (rookie != null && rookie >= season) { pct = 0.3; basis = 'rookie team: typical rookie level'; }
    else { pct = 0.35; basis = 'no results in the last two seasons'; }
    const opr = at(pct);
    m.set(+n, { opr, rank: null, pct, tier: tierOf(100 * pct), proj: basis, parts: { auto: opr * share.auto, tele: opr * share.tele, eg: opr * share.eg } });
  }
  return m;
}

/** Season strength per team, filled in batch by batch through `onBatch`. */
let queue: Promise<unknown> = Promise.resolve();
export function loadStats(season: number, nums: number[], active: number, onBatch: (m: Map<number, TeamStat | null>) => void): Promise<void> {
  // One loader at a time, so overlapping calls never hit FTCScout in parallel
  const run = queue.then(() => loadStatsNow(season, nums, active, onBatch));
  queue = run.catch(() => undefined);
  return run;
}

type QS = { tot: { value?: number; rank: number }; auto?: { value: number }; dc?: { value: number }; eg?: { value: number }; count: number } | null;
async function loadStatsNow(season: number, nums: number[], active: number, onBatch: (m: Map<number, TeamStat | null>) => void) {
  const store = readStats(season);
  if (Date.now() - store.at > FRESH) { store.s = {}; store.at = Date.now(); }
  const need = [...new Set(nums)].filter((n) => !(n in store.s));
  onBatch(toStats(store.s, season, active));
  try { if (await loadSpread(season)) onBatch(toStats(store.s, season, active)); } catch { /* fall back to the teams loaded so far */ }
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let failed = 0;
  for (let i = 0; i < need.length; i += 20) {
    const part = need.slice(i, i + 20);
    const q = `{ ${part.map((n) => `t${n}: teamByNumber(number:${n}){ rookieYear c: quickStats(season:${season}){ tot{ value rank } auto{ value } dc{ value } eg{ value } count } p1: quickStats(season:${season - 1}){ tot{ rank } count } p2: quickStats(season:${season - 2}){ tot{ rank } count } }`).join(' ')} }`;
    let d: Record<string, { rookieYear: number | null; c: QS; p1: QS; p2: QS } | null> | null = null;
    for (const backoff of [0, 1500, 4000, 9000]) {
      if (backoff) await wait(backoff);
      try { d = await gql(q, {}); break; } catch { /* FTCScout busy: try again */ }
    }
    if (!d) { failed++; continue; }
    for (const n of part) {
      const t = d[`t${n}`];
      const c = t?.c;
      store.s[n] = [c?.tot.value ?? null, c?.tot.rank ?? null, c?.count ?? null, c?.auto?.value ?? null, c?.dc?.value ?? null, c?.eg?.value ?? null,
        t?.p1?.tot.rank ?? null, t?.p1?.count ?? null, t?.p2?.tot.rank ?? null, t?.p2?.count ?? null, t?.rookieYear ?? null];
    }
    try { localStorage.setItem(statKey(season), JSON.stringify(store)); } catch { /* still usable this session */ }
    onBatch(toStats(store.s, season, active));
    await wait(250);
  }
  if (failed) throw new Error(`${failed} batch${failed > 1 ? 'es' : ''} failed`);
}

/** Monday of the week that holds this date (YYYY-MM-DD, local). */
export function weekOf(date: string) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const US: Record<string, string> = {
  AK: 'Alaska', AL: 'Alabama', AR: 'Arkansas', ARL: 'Arkansas (league)', AZ: 'Arizona', CA: 'California (all)', CALA: 'California: Los Angeles',
  CALS: 'California: LA South', CANO: 'California: NorCal', CASD: 'California: San Diego', CHS: 'Chesapeake (MD, VA, DC)', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', FCT: 'Florida: Central', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', IA: 'Iowa', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', KY: 'Kentucky', LA: 'Louisiana', MA: 'Massachusetts', MD: 'Maryland', MI: 'Michigan', MN: 'Minnesota', MOKS: 'Missouri & Kansas',
  MS: 'Mississippi', MT: 'Montana', NC: 'North Carolina', ND: 'North Dakota', NE: 'Nebraska', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NV: 'Nevada', NY: 'New York (all)', NYEX: 'New York: Excelsior', NYLI: 'New York: Long Island', NYNY: 'New York: NYC',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', PR: 'Puerto Rico', RI: 'Rhode Island', SC: 'South Carolina', TN: 'Tennessee',
  TX: 'Texas (all)', TXCE: 'Texas: Central', TXHO: 'Texas: Houston', TXNO: 'Texas: North', TXSO: 'Texas: South', TXWP: 'Texas: West & Panhandle',
  UT: 'Utah', VA: 'Virginia', VT: 'Vermont', WA: 'Washington', WI: 'Wisconsin', WV: 'West Virginia', WY: 'Wyoming',
};
const CA: Record<string, string> = { AB: 'Alberta', BC: 'British Columbia', NL: 'Newfoundland', ON: 'Ontario', QC: 'Quebec' };
const OTHER: Record<string, string> = {
  AE: 'UAE', AR: 'Argentina', AU: 'Australia', BR: 'Brazil', CN: 'China', CO: 'Colombia', CY: 'Cyprus', DE: 'Germany', EC: 'Ecuador', EG: 'Egypt',
  ES: 'Spain', FR: 'France', GB: 'United Kingdom', GR: 'Greece', HKG: 'Hong Kong', HU: 'Hungary', ID: 'Indonesia', IL: 'Israel', IN: 'India',
  IT: 'Italy', JM: 'Jamaica', JP: 'Japan', KR: 'South Korea', KZ: 'Kazakhstan', LT: 'Lithuania', MA: 'Morocco', MX: 'Mexico', MY: 'Malaysia',
  NG: 'Nigeria', NL: 'Netherlands', NZ: 'New Zealand', PA: 'Panama', PL: 'Poland', PT: 'Portugal', QA: 'Qatar', RO: 'Romania', RU: 'Russia',
  SA: 'Saudi Arabia', TH: 'Thailand', TR: 'Turkey', TW: 'Taiwan', UA: 'Ukraine', VN: 'Vietnam', ZA: 'South Africa', CMPIC: 'World Championship',
};

/** Regions small enough to load in one go (whole-country lists time out on FTCScout). */
export const REGIONS: [string, string][] = [
  ...Object.entries(US).map(([k, v]) => [`US${k}`, `US · ${v}`] as [string, string]),
  ...Object.entries(CA).map(([k, v]) => [`CA${k}`, `Canada · ${v}`] as [string, string]),
  ...Object.entries(OTHER).map(([k, v]) => [k, v] as [string, string]),
].sort((a, b) => a[1].localeCompare(b[1]));

/** Best guess at a region from an event code, e.g. CAONBUQ → CAON, USCANOBEQ → USCANO. */
export function regionFromCode(code: string) {
  const c = code.toUpperCase();
  return REGIONS.map(([k]) => k).filter((k) => c.startsWith(k)).sort((a, b) => b.length - a.length)[0] ?? null;
}

/** Active team count for a season (the base for season-wide tiers), cached for a day. */
export async function activeTeams(season: number): Promise<number> {
  const k = `ftcscout:active:${season}`;
  try { const c = JSON.parse(localStorage.getItem(k) || 'null'); if (c && Date.now() - c.at < 24 * 3600_000) return c.n; } catch { /* refetch */ }
  const d = await gql<{ n: number }>('query($s:Int!){ n: activeTeamsCount(season:$s) }', { s: season });
  try { localStorage.setItem(k, JSON.stringify({ n: d.n, at: Date.now() })); } catch { /* ignore */ }
  return d.n || 1;
}
