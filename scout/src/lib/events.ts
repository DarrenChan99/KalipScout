// Season event list for one region, with each event's registered teams and their season stats from FTCScout.
import { gql } from './api';
import { tierOf, type Tier } from './sim';

export interface ListTeam { num: number; name: string }
export interface TeamStat { opr: number; rank: number; tier: Tier }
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
type Stat = [number | null, number | null]; // [season OPR, world rank]
const statKey = (season: number) => `ftcscout:qs:${season}`;
const FRESH = 6 * 3600_000;

function readStats(season: number): { at: number; s: Record<number, Stat> } {
  try { return JSON.parse(localStorage.getItem(statKey(season)) || 'null') ?? { at: 0, s: {} }; } catch { return { at: 0, s: {} }; }
}

export function cachedStats(season: number, active: number) {
  return toStats(readStats(season).s, active);
}

function toStats(raw: Record<number, Stat>, active: number) {
  const m = new Map<number, TeamStat | null>();
  for (const [n, [v, r]] of Object.entries(raw)) m.set(+n, v == null || r == null ? null : { opr: v, rank: r, tier: tierOf(100 * (1 - r / active)) });
  return m;
}

/** Season-wide OPR and world rank per team, filled in batch by batch through `onBatch`. */
let queue: Promise<unknown> = Promise.resolve();
export function loadStats(season: number, nums: number[], active: number, onBatch: (m: Map<number, TeamStat | null>) => void): Promise<void> {
  // One loader at a time, so overlapping calls never hit FTCScout in parallel
  const run = queue.then(() => loadStatsNow(season, nums, active, onBatch));
  queue = run.catch(() => undefined);
  return run;
}

async function loadStatsNow(season: number, nums: number[], active: number, onBatch: (m: Map<number, TeamStat | null>) => void) {
  const store = readStats(season);
  if (Date.now() - store.at > FRESH) { store.s = {}; store.at = Date.now(); }
  const need = [...new Set(nums)].filter((n) => !(n in store.s));
  onBatch(toStats(store.s, active));
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  let failed = 0;
  for (let i = 0; i < need.length; i += 25) {
    const part = need.slice(i, i + 25);
    const q = `{ ${part.map((n) => `t${n}: teamByNumber(number:${n}){ quickStats(season:${season}){ tot{ value rank } } }`).join(' ')} }`;
    let d: Record<string, { quickStats: { tot: { value: number; rank: number } } | null } | null> | null = null;
    for (const backoff of [0, 1500, 4000, 9000]) {
      if (backoff) await wait(backoff);
      try { d = await gql(q, {}); break; } catch { /* FTCScout busy: try again */ }
    }
    if (!d) { failed++; continue; }
    for (const n of part) { const t = d[`t${n}`]?.quickStats?.tot; store.s[n] = t ? [t.value, t.rank] : [null, null]; }
    try { localStorage.setItem(statKey(season), JSON.stringify(store)); } catch { /* still usable this session */ }
    onBatch(toStats(store.s, active));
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
