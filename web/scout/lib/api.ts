// Event data from FIRST's FTC Events API, via the same-origin cached proxy (web/app/api/first).
// Shapes match FTCScout's, which the screens were first built on.
import { livestreamsByDay } from './ftcscout';

const API = '/api/first';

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
  /** FIRST's official ranking. rs: ranking score (sortOrder1), tb: first tiebreaker (sortOrder2), mp: matches played. */
  stats: { rank?: number; wins?: number; losses?: number; ties?: number; rs?: number | null; tb?: number | null; mp?: number | null } | null;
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

// Bonus ranking point names, in the order shown as dots (rpA, rpB, rpC).
/** What FIRST ranks by, in order: its ranking score, then the first tiebreaker. */
export const rankLabels = (season: number) =>
  season >= 2025
    ? { rs: 'RS', rsTip: 'Ranking score: average ranking points per match. FIRST ranks by this first.', tb: 'Avg pts', tbTip: 'Average match points: FIRST\'s first tiebreaker when ranking scores tie.' }
    : { rs: 'RP', rsTip: 'Ranking points. FIRST ranks by this first.', tb: 'TBP', tbTip: 'Tiebreaker points: FIRST\'s first tiebreaker when RP tie.' };

export const RP_NAMES: Record<number, string[]> = {
  2025: ['Movement', 'Goal', 'Pattern'],
  2026: ['Swarm', 'Pollinator 1', 'Pollinator 2'],
};

/** GET /api/first with a progress tick and plain-English errors. */
export async function getJSON<T>(params: Record<string, string | number>, onTick?: (sec: number) => void): Promise<T> {
  const ctl = new AbortController();
  const t0 = Date.now();
  const tick = onTick ? setInterval(() => onTick(Math.round((Date.now() - t0) / 1000)), 1000) : undefined;
  const kill = setTimeout(() => ctl.abort(), 150_000);
  try {
    const r = await fetch(`${API}?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`, { signal: ctl.signal });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.error ?? `FIRST's API answered ${r.status}. Try again in a minute.`);
    return j as T;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('FIRST took over 2.5 minutes to answer. Try again shortly.');
    if (e instanceof TypeError) throw new Error('Could not reach the server. Check your connection.');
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
  const ev = await getJSON<RawEvent | null>({ kind: 'event', season, code }, onTick);
  // FIRST has one stream link per event; FTCScout often has one per day. Extra: skipped if it fails.
  if (ev && !ev.livestreamsByDay?.length) ev.livestreamsByDay = await livestreamsByDay(season, code).catch(() => []);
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
  return getJSON<EventHit[]>({ kind: 'search', season, q: text }, onTick);
}
