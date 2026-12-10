// Season event list for one region, with each event's registered teams and their season stats, from FIRST.
import { getJSON } from './api';
import { tierOf, type Tier } from './sim';

export interface ListTeam { num: number; name: string }
export interface TeamStat { opr: number; rank: number; tier: Tier }
export interface ListEvent {
  code: string; name: string; start: string; end: string; type: string;
  city: string; stream: string | null; teams: ListTeam[];
}
export interface EventList { season: number; region: string; at: number; active: number; events: ListEvent[] }

const key = (season: number, region: string) => `ftcscout:events:${season}:${region}`;

export function cachedList(season: number, region: string): EventList | null {
  try { return JSON.parse(localStorage.getItem(key(season, region)) || 'null'); } catch { return null; }
}

const inflight = new Map<string, Promise<EventList>>();

/** One request per region at a time; retry once when FIRST is busy. */
export function fetchList(season: number, region: string, onTick?: (s: number) => void): Promise<EventList> {
  const k = key(season, region);
  let p = inflight.get(k);
  if (!p) {
    p = load(season, region, onTick).catch(async (e) => {
      if (!/answer/i.test((e as Error).message)) throw e;
      await new Promise((r) => setTimeout(r, 4000));
      return load(season, region, onTick);
    }).finally(() => inflight.delete(k));
    inflight.set(k, p);
  }
  return p;
}

async function load(season: number, region: string, onTick?: (s: number) => void): Promise<EventList> {
  const { active, events } = await getJSON<{ active: number; events: ListEvent[] }>({ kind: 'region', season, region }, onTick);
  const list = { season, region, at: Date.now(), active, events };
  // Keep the cache small: big regions can be several hundred KB
  try { localStorage.setItem(key(season, region), JSON.stringify(list)); }
  catch { try { Object.keys(localStorage).filter((k) => k.startsWith('ftcscout:events:')).forEach((k) => localStorage.removeItem(k)); localStorage.setItem(key(season, region), JSON.stringify(list)); } catch { /* still usable this session */ } }
  return list;
}

// Season OPR and world rank for every team, computed server-side from FIRST results (lib/first.ts seasonStats).
type Stat = [number, number]; // [season OPR, world rank]
type Season = { at: number; active: number; s: Record<number, Stat> };
const statKey = (season: number) => `first:qs:${season}`;
const FRESH = 6 * 3600_000;

function readStats(season: number): Season | null {
  try { return JSON.parse(localStorage.getItem(statKey(season)) || 'null'); } catch { return null; }
}

export function cachedStats(season: number, active: number, nums: number[] = []) {
  return toStats(readStats(season)?.s ?? {}, active, nums);
}

/** Teams in `nums` with no results this season map to null ("no results yet"). */
function toStats(raw: Record<number, Stat>, active: number, nums: number[]) {
  const m = new Map<number, TeamStat | null>();
  for (const n of nums) m.set(n, null);
  for (const [n, [v, r]] of Object.entries(raw)) m.set(+n, { opr: v, rank: r, tier: tierOf(100 * (1 - r / active)) });
  return m;
}

const inflightStats = new Map<number, Promise<Season>>();
function seasonStats(season: number): Promise<Season> {
  const c = readStats(season);
  if (c && Date.now() - c.at < FRESH) return Promise.resolve(c);
  let p = inflightStats.get(season);
  if (p) return p;
  p = getJSON<{ active: number; s: Record<number, Stat> }>({ kind: 'stats', season })
    .then((d) => {
      const v = { at: Date.now(), active: d.active || 1, s: d.s };
      try { localStorage.setItem(statKey(season), JSON.stringify(v)); } catch { /* still usable this session */ }
      return v;
    })
    .finally(() => inflightStats.delete(season));
  inflightStats.set(season, p);
  return p;
}

/** Season-wide OPR and world rank per team, handed to `onBatch` once loaded. */
export async function loadStats(season: number, nums: number[], active: number, onBatch: (m: Map<number, TeamStat | null>) => void): Promise<void> {
  const d = await seasonStats(season);
  onBatch(toStats(d.s, active || d.active, nums));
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

/** Regions to pick from (FIRST region-code prefixes). */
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

/** Teams with results this season (the base for season-wide tiers). */
export async function activeTeams(season: number): Promise<number> {
  return (await seasonStats(season)).active;
}
