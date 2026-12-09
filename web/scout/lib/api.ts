// FTCScout GraphQL client. Docs: https://ftcscout.org/api
const API = '/api/ftcscout'; // same-origin proxy with a shared server cache (web/app/api/ftcscout)

export type Alliance = 'Red' | 'Blue';

export interface RawAlliance {
  auto: number;
  eg: number;
  np: number;
  total: number;
  rpA?: boolean | null;
  rpB?: boolean | null;
  rpC?: boolean | null;
}

export interface RawMatch {
  id: number;
  matchNum: number;
  series: number;
  tournamentLevel: 'Quals' | 'Semis' | 'Finals' | 'DoubleElim';
  description: string;
  hasBeenPlayed: boolean;
  scheduledStartTime?: string | null;
  actualStartTime?: string | null;
  teams: { teamNumber: number; alliance: Alliance; station: string; noShow: boolean; dq: boolean }[];
  scores: { red: RawAlliance; blue: RawAlliance } | null;
}

export interface RawTeam {
  teamNumber: number;
  team: { name: string } | null;
  stats: { rank?: number; wins?: number; losses?: number; ties?: number } | null;
}

export interface RawEvent {
  season: number;
  code: string;
  name: string;
  start: string;
  end: string;
  type: string;
  timezone?: string;
  liveStreamURL?: string | null;
  livestreamsByDay?: { day: string; liveStreamURL: string | null }[];
  location?: { venue?: string | null; city?: string | null; state?: string | null } | null;
  teams: RawTeam[];
  matches: RawMatch[];
}

export interface EventHit {
  code: string;
  name: string;
  start: string;
  type: string;
}

export const SEASONS = [
  { year: 2026, label: '2026–27 BIOBUZZ' },
  { year: 2025, label: '2025–26 DECODE' },
  { year: 2024, label: '2024–25 INTO THE DEEP' },
  { year: 2023, label: '2023–24 CENTERSTAGE' },
  { year: 2022, label: '2022–23 POWERPLAY' },
];
const YEARS = SEASONS.map((s) => s.year);

// Endgame field differs by season. In 2024+ it is part of dcPoints; in 2022–23 it is separate.
const EG: Record<number, string> = {
  2022: 'egPoints',
  2023: 'egPoints',
  2024: 'dcParkPoints',
  2025: 'dcBasePoints',
  2026: 'dcParkPoints',
};
// Bonus ranking points, in the order shown as dots.
const RP: Record<number, string[]> = {
  2025: ['movementRp', 'goalRp', 'patternRp'],
  2026: ['swarmRp', 'pollinator1Rp', 'pollinator2Rp'],
};
export const RP_NAMES: Record<number, string[]> = {
  2025: ['Movement', 'Goal', 'Pattern'],
  2026: ['Swarm', 'Pollinator 1', 'Pollinator 2'],
};

function allianceFields(y: number) {
  const rp = (RP[y] ?? []).map((f, i) => `rp${'ABC'[i]}:${f}`).join(' ');
  return `{ auto:autoPoints eg:${EG[y]} np:totalPointsNp total:totalPoints ${rp} }`;
}

const EVENT_QUERY = `query($season:Int!,$code:String!){ eventByCode(season:$season,code:$code){
  season code name start end type timezone liveStreamURL livestreamsByDay{ day liveStreamURL } location{ venue city state }
  teams{ teamNumber team{ name } stats{ ${YEARS.map((y) => `...on TeamEventStats${y}{ rank wins losses ties }`).join(' ')} } }
  matches{ id matchNum series tournamentLevel description hasBeenPlayed scheduledStartTime actualStartTime
    teams{ teamNumber alliance station noShow dq }
    scores{ ${YEARS.map((y) => `...on MatchScores${y}{ red${allianceFields(y)} blue${allianceFields(y)} }`).join(' ')} } } } }`;

export async function gql<T>(query: string, variables: object, onTick?: (sec: number) => void): Promise<T> {
  const ctl = new AbortController();
  const t0 = Date.now();
  const tick = onTick ? setInterval(() => onTick(Math.round((Date.now() - t0) / 1000)), 1000) : undefined;
  const kill = setTimeout(() => ctl.abort(), 150_000);
  try {
    const r = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: ctl.signal,
    });
    if (!r.ok) throw new Error(`FTCScout answered ${r.status}. It may be overloaded; try again in a minute.`);
    const j = await r.json();
    if (j.errors?.length) {
      const m = String(j.errors[0].message);
      throw new Error(/too many clients|timeout|connection/i.test(m) ? 'FTCScout is busy right now. Try again in a minute.' : m);
    }
    return j.data as T;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('FTCScout took over 2.5 minutes to answer. Try again shortly.');
    if (e instanceof TypeError) throw new Error('Could not reach FTCScout. Check your connection.');
    throw e;
  } finally {
    clearInterval(tick);
    clearTimeout(kill);
  }
}

const cacheKey = (season: number, code: string) => `ftcscout:event:${season}:${code}`;

export function cachedEvent(season: number, code: string): { ev: RawEvent; at: number } | null {
  try {
    const s = localStorage.getItem(cacheKey(season, code));
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
}

export async function fetchEvent(season: number, code: string, onTick?: (s: number) => void): Promise<RawEvent | null> {
  const d = await gql<{ eventByCode: RawEvent | null }>(EVENT_QUERY, { season, code }, onTick);
  const ev = d.eventByCode;
  if (ev) {
    try {
      localStorage.setItem(cacheKey(season, code), JSON.stringify({ ev, at: Date.now() }));
    } catch {
      /* storage full: still usable this session */
    }
  }
  return ev;
}

export async function searchEvents(season: number, text: string, onTick?: (s: number) => void) {
  const d = await gql<{ eventsSearch: EventHit[] }>(
    'query($s:Int!,$q:String!){ eventsSearch(season:$s,searchText:$q,limit:12){ code name start type } }',
    { s: season, q: text },
    onTick,
  );
  return d.eventsSearch ?? [];
}
