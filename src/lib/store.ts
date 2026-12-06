// Scouting data lives on this device (localStorage). It moves between devices by automatic sync
// (Firebase, see sync.ts), QR code, or file. Deletes are kept as tombstones so they sync too.
import { useSyncExternalStore } from 'react';
import { fieldPoints, gameFor, type Phase } from './games';

export interface MatchEntry {
  id: string;
  kind: 'match';
  season: number;
  event: string;
  match: string; // short label, e.g. Q12
  team: number;
  alliance: 'Red' | 'Blue';
  scout: string;
  v: Record<string, number>;
  driving: number; // 1-5, 0 = not rated
  defense: number;
  noShow: boolean;
  broke: boolean;
  minor: number;
  major: number;
  notes: string;
  at: number;
  deleted?: boolean;
  uid?: string; // device that wrote it (set when synced)
}

export interface PitEntry {
  id: string;
  kind: 'pit';
  season: number;
  event: string;
  team: number;
  scout: string;
  drive: string;
  caps: string[];
  autos: string;
  cycle: number | null;
  notes: string;
  at: number;
  deleted?: boolean;
  uid?: string; // device that wrote it (set when synced)
}

export type Entry = MatchEntry | PitEntry;

interface Data {
  /** Everything, including deleted entries (tombstones) */
  all: Entry[];
  /** Live entries only: what the app shows */
  entries: Entry[];
  scout: string;
}

const KEY = 'ftcscout:scout';
const make = (all: Entry[], scout: string): Data => ({ all, entries: all.filter((e) => !e.deleted), scout });
let data: Data = load();
const subs = new Set<() => void>();

function load(): Data {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (d && Array.isArray(d.entries)) return make(d.entries, d.scout ?? '');
  } catch {
    /* fall through */
  }
  return make([], '');
}

function save(next: Data) {
  data = next;
  try {
    localStorage.setItem(KEY, JSON.stringify({ entries: data.all, scout: data.scout }));
  } catch {
    /* storage full */
  }
  subs.forEach((f) => f());
}

window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    data = load();
    subs.forEach((f) => f());
  }
});

/** Called with each entry this device creates, changes or deletes (sync.ts uploads it). */
let localChange: ((e: Entry) => void) | null = null;
export const setLocalChangeHandler = (f: ((e: Entry) => void) | null) => {
  localChange = f;
};
export const allEntries = () => data.all;

export function useScout() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => data,
  );
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function upsert(e: Entry) {
  save(make([...data.all.filter((x) => x.id !== e.id), e], data.scout));
  localChange?.(e);
}
export function remove(id: string) {
  const old = data.all.find((x) => x.id === id);
  if (!old) return;
  upsert({ ...old, deleted: true, at: Date.now() });
}
export function setScoutName(scout: string) {
  save(make(data.all, scout));
}

/**
 * Merges entries from another device or the cloud. Same id: the newest (`at`) wins, deletes included.
 * Does not re-upload. Returns how many entries were new or newer.
 */
export function importEntries(list: unknown[]): number {
  const byId = new Map(data.all.map((e) => [e.id, e]));
  let n = 0;
  for (const x of list) {
    if (!isEntry(x)) continue;
    const old = byId.get(x.id);
    if (!old || old.at < x.at) {
      byId.set(x.id, x);
      n++;
    }
  }
  if (n) save(make([...byId.values()], data.scout));
  return n;
}

function isEntry(x: unknown): x is Entry {
  const e = x as Entry;
  return !!e && typeof e.id === 'string' && (e.kind === 'match' || e.kind === 'pit') &&
    typeof e.team === 'number' && typeof e.event === 'string' && typeof e.season === 'number' && typeof e.at === 'number';
}

// QR payloads: a prefix so we only accept our own codes.
const PREFIX = 'FTCEPA1:';
export const toPayload = (list: Entry[]) => PREFIX + JSON.stringify(list);
export function fromPayload(s: string): Entry[] | null {
  if (!s.startsWith(PREFIX)) return null;
  try {
    const v = JSON.parse(s.slice(PREFIX.length));
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
/** Splits entries into QR-sized groups (about 1,400 characters each). */
export function chunk(list: Entry[], max = 1400): Entry[][] {
  const out: Entry[][] = [];
  let cur: Entry[] = [];
  for (const e of list) {
    if (cur.length && toPayload([...cur, e]).length > max) {
      out.push(cur);
      cur = [];
    }
    cur.push(e);
  }
  if (cur.length) out.push(cur);
  return out;
}

export function entryPoints(e: MatchEntry): Record<Phase | 'tot', number> {
  const g = gameFor(e.season);
  const r = { auto: 0, tele: 0, eg: 0, tot: 0 };
  for (const f of g.fields) {
    const p = fieldPoints(f, e.v[f.id] ?? 0);
    r[f.phase] += p;
    r.tot += p;
  }
  return r;
}

export interface ScoutSummary {
  n: number;
  auto: number;
  tele: number;
  eg: number;
  tot: number;
  driving: number | null;
  defense: number | null;
  reliability: number; // share of scouted matches without a no-show or breakdown
  notes: { match: string; text: string; scout: string }[];
  pit: PitEntry | null;
  /** Scouting EPA: the same update rule as match EPA, run on this robot's own scouted points. */
  sepa: Record<Phase | 'tot', number> | null;
}

/** Sort key for a match label: quals first, then playoffs, by number. */
const matchOrder = (m: string) => (m.startsWith('Q') ? 0 : 10000) + (parseInt(m.replace(/\D/g, ''), 10) || 0);

export function summarize(entries: Entry[], season: number, event: string): Map<number, ScoutSummary> {
  const out = new Map<number, ScoutSummary>();
  const get = (t: number) => {
    let s = out.get(t);
    if (!s) {
      s = { n: 0, auto: 0, tele: 0, eg: 0, tot: 0, driving: null, defense: null, reliability: 1, notes: [], pit: null, sepa: null };
      out.set(t, s);
    }
    return s;
  };
  const acc = new Map<number, { d: number[]; f: number[]; bad: number }>();
  for (const e of entries) {
    if (e.season !== season || e.event !== event) continue;
    const s = get(e.team);
    if (e.kind === 'pit') {
      if (!s.pit || s.pit.at < e.at) s.pit = e;
      continue;
    }
    const p = entryPoints(e);
    s.n++;
    s.auto += p.auto;
    s.tele += p.tele;
    s.eg += p.eg;
    s.tot += p.tot;
    const a = acc.get(e.team) ?? { d: [], f: [], bad: 0 };
    if (e.driving) a.d.push(e.driving);
    if (e.defense) a.f.push(e.defense);
    if (e.noShow || e.broke) a.bad++;
    acc.set(e.team, a);
    if (e.notes.trim()) s.notes.push({ match: e.match, text: e.notes.trim(), scout: e.scout });
  }
  // Scouting EPA. Everyone starts at the average scouted robot; each scouted match moves the rating
  // by K × (scouted − rating), K easing from 0.5 to 0.33 by the 6th match, like match EPA.
  // No-shows are skipped. If two scouts covered the same robot in the same match, the newest entry wins.
  const perTeam = new Map<number, Map<string, MatchEntry>>();
  for (const e of entries) {
    if (e.kind !== 'match' || e.season !== season || e.event !== event || e.noShow) continue;
    const m = perTeam.get(e.team) ?? new Map<string, MatchEntry>();
    if (!m.has(e.match) || m.get(e.match)!.at < e.at) m.set(e.match, e);
    perTeam.set(e.team, m);
  }
  const allPts = [...perTeam.values()].flatMap((m) => [...m.values()].map(entryPoints));
  const prior = { auto: 0, tele: 0, eg: 0, tot: 0 };
  for (const k of ['auto', 'tele', 'eg', 'tot'] as const) prior[k] = allPts.length ? allPts.reduce((a, p) => a + p[k], 0) / allPts.length : 0;
  for (const [t, m] of perTeam) {
    const r = { ...prior };
    [...m.values()].sort((a, b) => matchOrder(a.match) - matchOrder(b.match)).forEach((e, n) => {
      const p = entryPoints(e);
      const K = n < 6 ? 0.5 - (0.17 * n) / 6 : 0.33;
      for (const k of ['auto', 'tele', 'eg', 'tot'] as const) r[k] += K * (p[k] - r[k]);
    });
    get(t).sepa = r;
  }

  for (const [t, s] of out) {
    if (s.n) {
      s.auto /= s.n;
      s.tele /= s.n;
      s.eg /= s.n;
      s.tot /= s.n;
    }
    const a = acc.get(t);
    if (a) {
      const avg = (x: number[]) => (x.length ? x.reduce((p, c) => p + c, 0) / x.length : null);
      s.driving = avg(a.d);
      s.defense = avg(a.f);
      s.reliability = s.n ? 1 - a.bad / s.n : 1;
    }
  }
  return out;
}

// Per-event picklist state
export interface Picklist {
  us: number | null;
  weights: Record<string, number>;
  order: number[] | null; // manual order; null = sort by score
  status: Record<number, 'picked' | 'declined'>;
}
const pkKey = (season: number, event: string) => `ftcscout:pick:${season}:${event}`;
export function loadPick(season: number, event: string): Picklist {
  try {
    const p = JSON.parse(localStorage.getItem(pkKey(season, event)) || 'null');
    if (p) return p;
  } catch {
    /* default */
  }
  return { us: null, weights: { epa: 5, sepa: 3, auto: 2, tele: 2, eg: 2, rel: 3, drive: 1, def: 0 }, order: null, status: {} };
}
export function savePick(season: number, event: string, p: Picklist) {
  try {
    localStorage.setItem(pkKey(season, event), JSON.stringify(p));
  } catch {
    /* storage full */
  }
}

export function download(name: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
