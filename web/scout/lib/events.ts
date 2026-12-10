// Season event list for one region, with each event's registered teams and their season stats, from FIRST.
import { getJSON } from './api';
import { buildRaw, toStats, type TeamStat } from './strength';
import { loadExact, overlay, readExact } from './ftcscout';
export { strengthLine, type TeamStat } from './strength';

export interface ListTeam { num: number; name: string }
export interface ListEvent {
  code: string; name: string; start: string; end: string; type: string;
  city: string; stream: string | null; teams: ListTeam[];
  /** Teams came from norcalftc.org registration; link is set when FIRST doesn't list the event at all. */
  norcal?: { url: string; registered: string; external?: boolean };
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

// Season strength per team from FIRST (lib/first.ts seasonStats, via /api/first?kind=stats):
// this season in full, plus world ranks from the two seasons before for projections (lib/strength.ts).
type Cur = { active: number; s: Record<number, number[]> }; // team → [opr, rank, auto, teleop+endgame]
type Past = { active: number; s: Record<number, number> };  // team → world rank
type Season = { at: number; cur: Cur; p1: Past | null; p2: Past | null };
const statKey = (season: number) => `first:qs2:${season}`;
const FRESH = 6 * 3600_000;

function readStats(season: number): Season | null {
  try { localStorage.removeItem(`first:qs:${season}`); } catch { /* old format */ }
  try { return JSON.parse(localStorage.getItem(statKey(season)) || 'null'); } catch { return null; }
}

// FIRST's numbers for every team, corrected with FTCScout's exact ones for the teams already fetched (lib/ftcscout.ts).
const strength = (season: number, d: Season, nums: number[]) =>
  toStats(overlay(buildRaw(d.cur, d.p1, d.p2, nums), readExact(season).s), season, d.cur.active || 1);

export function cachedStats(season: number, _active: number, nums: number[] = []) {
  const d = readStats(season);
  return d ? strength(season, d, nums) : new Map<number, TeamStat | null>(nums.map((n) => [n, null]));
}

const fetchSeason = (season: number) => getJSON<Cur>({ kind: 'stats', season });
const ranksOnly = (c: Cur): Past => ({ active: c.active, s: Object.fromEntries(Object.entries(c.s).map(([n, v]) => [n, v[1]])) });

const inflightStats = new Map<number, Promise<Season>>();
function seasonStats(season: number): Promise<Season> {
  const c = readStats(season);
  if (c && Date.now() - c.at < FRESH) return Promise.resolve(c);
  let p = inflightStats.get(season);
  if (p) return p;
  // Past seasons are only for projections: if one fails, those teams fall back to the default.
  const past = (s: number) => fetchSeason(s).then(ranksOnly, () => null);
  p = Promise.all([fetchSeason(season), past(season - 1), past(season - 2)])
    .then(([cur, p1, p2]) => {
      const v = { at: Date.now(), cur: { active: cur.active || 1, s: cur.s }, p1, p2 };
      try { localStorage.setItem(statKey(season), JSON.stringify(v)); } catch { /* still usable this session */ }
      return v;
    })
    .finally(() => inflightStats.delete(season));
  inflightStats.set(season, p);
  return p;
}

/** Strength for every team in `nums` (real this season, or projected), handed to `onBatch` once loaded. */
export async function loadStats(season: number, nums: number[], _active: number, onBatch: (m: Map<number, TeamStat | null>) => void): Promise<void> {
  // If FIRST's season stats can't load, FTCScout's numbers alone still fill in the teams on screen.
  const d = await seasonStats(season).catch((): Season => ({ at: 0, cur: { active: 1, s: {} }, p1: null, p2: null }));
  onBatch(strength(season, d, nums));
  // Then FTCScout's exact parts and past seasons, batch by batch. A failure there just leaves FIRST's numbers.
  await loadExact(season, nums, () => onBatch(strength(season, d, nums))).catch(() => undefined);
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
  return (await seasonStats(season)).cur.active;
}
