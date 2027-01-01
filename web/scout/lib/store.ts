// Scouting data lives on this device (localStorage). It moves between devices by automatic sync
// (Firebase, see sync.ts), QR code, or file. Deletes are kept as tombstones so they sync too.
import { useSyncExternalStore } from 'react';
import { fieldPoints, gameFor, type Phase } from './games';
import type { MatchRow } from './model';
import type { RunType, Tap } from './practice';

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
  best?: string; // "What's the best part of your robot?" in the team's own words
  notes: string;
  at: number;
  deleted?: boolean;
  uid?: string; // device that wrote it (set when synced)
}

/** A practice run (spec 013): raw taps, everything else is derived in practice.ts. event is always 'PRACTICE'. */
export interface PracticeEntry {
  id: string;
  kind: 'practice';
  season: number;
  event: string;
  team: number; // 0: the run belongs to the signed-in team through sync scoping
  name: string;
  type: RunType;
  session: 'practice' | 'scrim';
  driver: string;
  volt: number | null;
  scout: string;
  started: number; // epoch ms at Start
  dur: number; // s of run time, pauses excluded
  taps: Tap[];
  handTips?: boolean; // tips are only the TIP taps; older runs also logged one at every 8 made
  at: number;
  deleted?: boolean;
  uid?: string;
}
export const PRACTICE_EVENT = 'PRACTICE';

export type Entry = MatchEntry | PitEntry | PracticeEntry;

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
  if (e.key?.startsWith(PK)) {
    pkCache.delete(e.key.slice(PK.length));
    pkSubs.forEach((f) => f());
  }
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
/** Forgets entries on this device only, without telling the team (the demo's Start over). */
export function forgetLocal(drop: (e: Entry) => boolean) {
  save(make(data.all.filter((e) => !drop(e)), data.scout));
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
  return !!e && typeof e.id === 'string' && (e.kind === 'match' || e.kind === 'pit' || (e.kind === 'practice' && Array.isArray(e.taps))) &&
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

/** One scouted robot-match, with its contribution to the alliance. */
export interface ScoutGame {
  match: string;
  alliance: 'Red' | 'Blue';
  direct: number; // points the form gives this robot
  shots: number;
  tips: number | null; // hive tips the scout counted; null when none were entered (older entries had no counter)
  /** Alliance-wide points credited to this robot by its share of the alliance's shots. Null before the official score is in. */
  credited: number | null;
  shotShare: number | null; // this robot's share of its alliance's shots
  contrib: number; // direct + credited
  allianceNp: number | null; // official alliance score without penalties
  share: number | null; // contrib / allianceNp
  expected: number | null; // this robot's scouting EPA before the match
  diff: number | null; // contrib − expected
  flag: 'up' | 'down' | null; // played clearly better or worse than expected
  noShow: boolean;
  broke: boolean;
}

export interface ScoutSummary {
  n: number;
  auto: number;
  tele: number;
  eg: number;
  tot: number;
  /** Average contribution: own points plus credited alliance-wide points. */
  contrib: number | null;
  /** Average share of the alliance's score (matches with an official score). */
  share: number | null;
  driving: number | null;
  defense: number | null;
  reliability: number; // share of scouted matches without a no-show or breakdown
  /** Auto align, over the matches it played: how many every time / sometimes, out of how many. */
  align: { always: number; some: number; of: number };
  notes: { match: string; text: string; scout: string }[];
  pit: PitEntry | null;
  /**
   * Scouting EPA: the same update rule as match EPA, run on this robot's scouted matches.
   * Auto/teleop/endgame use the robot's own points; the total uses its contribution, which includes
   * alliance-wide points credited by shot share.
   */
  sepa: Record<Phase | 'tot', number> | null;
  games: ScoutGame[];
}

/** Sort key for a match label: quals first, then playoffs, by number. */
const matchOrder = (m: string) => (m.startsWith('Q') ? 0 : 10000) + (parseInt(m.replace(/\D/g, ''), 10) || 0);
const shotsOf = (e: MatchEntry) => gameFor(e.season).shots.reduce((a, id) => a + (e.v[id] ?? 0), 0);
const tipsOf = (e: MatchEntry) => {
  const seen = (gameFor(e.season).tips ?? []).map((id) => e.v[id]).filter((n) => n != null);
  return seen.length ? seen.reduce((a, b) => a + b, 0) : null;
};
const mean = (x: number[]) => (x.length ? x.reduce((a, b) => a + b, 0) / x.length : null);

export function summarize(entries: Entry[], season: number, event: string, matches: MatchRow[] = []): Map<number, ScoutSummary> {
  const out = new Map<number, ScoutSummary>();
  const get = (t: number) => {
    let s = out.get(t);
    if (!s) {
      s = { n: 0, auto: 0, tele: 0, eg: 0, tot: 0, contrib: null, share: null, driving: null, defense: null, reliability: 1, align: { always: 0, some: 0, of: 0 }, notes: [], pit: null, sepa: null, games: [] };
      out.set(t, s);
    }
    return s;
  };
  // Newest entry per robot per match (two scouts on one robot: the newest wins).
  const latest = new Map<string, MatchEntry>();
  const acc = new Map<number, { d: number[]; f: number[]; bad: number }>();
  for (const e of entries) {
    if (e.season !== season || e.event !== event || e.kind === 'practice') continue;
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
    if (!e.noShow) {
      s.align.of++;
      if (e.v.align === 2) s.align.always++;
      else if (e.v.align === 1) s.align.some++;
    }
    acc.set(e.team, a);
    if (e.notes.trim()) s.notes.push({ match: e.match, text: e.notes.trim(), scout: e.scout });
    const k = `${e.team}:${e.match}`;
    if (!latest.has(k) || latest.get(k)!.at < e.at) latest.set(k, e);
  }

  // Averages used when a partner robot wasn't scouted.
  const played = [...latest.values()].filter((e) => !e.noShow);
  const evDirect = mean(played.map((e) => entryPoints(e).tot)) ?? 0;
  const evShots = mean(played.map(shotsOf)) ?? 0;
  const teamAvg = new Map<number, { d: number; s: number }>();
  for (const t of new Set(played.map((e) => e.team))) {
    const es = played.filter((e) => e.team === t);
    teamAvg.set(t, { d: mean(es.map((e) => entryPoints(e).tot))!, s: mean(es.map(shotsOf))! });
  }
  const byShort = new Map(matches.map((m) => [m.short, m]));

  // Contribution per scouted robot-match.
  // Alliance-wide points = official alliance score (no penalties) − both robots' own points.
  // Each robot gets a share of those by its share of the alliance's shots.
  const games = new Map<number, ScoutGame[]>();
  for (const e of latest.values()) {
    const m = byShort.get(e.match);
    const side = m ? (m.red.includes(e.team) ? 'Red' : m.blue.includes(e.team) ? 'Blue' : e.alliance) : e.alliance;
    const np = m && m.played ? (side === 'Red' ? m.npRed : m.npBlue) : null;
    const d = e.noShow ? 0 : entryPoints(e).tot;
    const sh = e.noShow ? 0 : shotsOf(e);
    const partner = m ? (side === 'Red' ? m.red : m.blue).find((t) => t !== e.team) : undefined;
    let pd = 0, ps = 0;
    if (partner != null) {
      const pe = latest.get(`${partner}:${e.match}`);
      const officialNoShow = m?.raw.teams.find((x) => x.teamNumber === partner)?.noShow;
      if (pe) { pd = pe.noShow ? 0 : entryPoints(pe).tot; ps = pe.noShow ? 0 : shotsOf(pe); }
      else if (!officialNoShow) { const a = teamAvg.get(partner); pd = a?.d ?? evDirect; ps = a?.s ?? evShots; }
    }
    let credited: number | null = null, shotShare: number | null = null;
    if (np != null) {
      shotShare = e.noShow ? 0 : sh + ps > 0 ? sh / (sh + ps) : partner != null ? 0.5 : 1;
      credited = Math.max(0, np - d - pd) * shotShare;
    }
    const contrib = d + (credited ?? 0);
    const g: ScoutGame = {
      match: e.match, alliance: side, direct: d, shots: sh, tips: e.noShow ? null : tipsOf(e), credited, shotShare, contrib, allianceNp: np,
      share: np ? contrib / np : null, expected: null, diff: null, flag: null, noShow: e.noShow, broke: e.broke,
    };
    games.set(e.team, [...(games.get(e.team) ?? []), g]);
  }

  // Scouting EPA. Everyone starts at the average scouted robot; each scouted match moves the rating
  // by K × (scouted − rating), K easing from 0.5 to 0.33 by the 6th match, like match EPA. No-shows are skipped.
  const live = [...games.values()].flat().filter((g) => !g.noShow);
  const liveEntries = played;
  const prior = {
    auto: mean(liveEntries.map((e) => entryPoints(e).auto)) ?? 0,
    tele: mean(liveEntries.map((e) => entryPoints(e).tele)) ?? 0,
    eg: mean(liveEntries.map((e) => entryPoints(e).eg)) ?? 0,
    tot: mean(live.map((g) => g.contrib)) ?? 0,
  };
  for (const [t, list] of games) {
    list.sort((a, b) => matchOrder(a.match) - matchOrder(b.match));
    const r = { ...prior };
    let n = 0;
    for (const g of list) {
      if (g.noShow) continue;
      const e = latest.get(`${t}:${g.match}`)!;
      const p = entryPoints(e);
      if (n > 0) { g.expected = r.tot; g.diff = g.contrib - r.tot; }
      const K = n < 6 ? 0.5 - (0.17 * n) / 6 : 0.33;
      r.auto += K * (p.auto - r.auto);
      r.tele += K * (p.tele - r.tele);
      r.eg += K * (p.eg - r.eg);
      r.tot += K * (g.contrib - r.tot);
      n++;
    }
    const s = get(t);
    if (n) s.sepa = r;
    s.games = list;
    s.contrib = mean(list.filter((g) => !g.noShow).map((g) => g.contrib));
    s.share = mean(list.filter((g) => g.share != null).map((g) => g.share!));
  }

  // Surprises: clearly above or below what the robot's own history predicted.
  // "Clearly" = 1.5× the typical miss at this event, and at least 10 points.
  const diffs = live.filter((g) => g.diff != null).map((g) => g.diff!);
  const typical = diffs.length >= 5 ? Math.sqrt(diffs.reduce((a, d) => a + d * d, 0) / diffs.length) : 15;
  const limit = Math.max(10, 1.5 * typical);
  for (const list of games.values())
    for (const g of list) {
      if (g.noShow || g.broke) g.flag = 'down';
      else if (g.diff != null && Math.abs(g.diff) > limit) g.flag = g.diff > 0 ? 'up' : 'down';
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

// Per-event picklist state, synced to the team (sync.ts). Newest `at` wins.
export interface Picklist {
  us: number | null;
  weights: Record<string, number>;
  order: number[] | null; // manual order; null = sort by score
  status: Record<number, 'picked' | 'declined'>;
  at?: number;
}
const PK = 'ftcscout:pick:';
const pkId = (season: number, event: string) => `${season}:${event}`;
const pkSubs = new Set<() => void>();
const pkCache = new Map<string, Picklist>();
const defaultPick = (): Picklist => ({ us: null, weights: { epa: 5, sepa: 3, auto: 2, tele: 2, eg: 2, rel: 3, drive: 1, def: 0 }, order: null, status: {} });
function readPick(id: string): Picklist {
  let p = pkCache.get(id);
  if (p) return p;
  try {
    p = JSON.parse(localStorage.getItem(PK + id) || 'null') ?? defaultPick();
  } catch {
    p = defaultPick();
  }
  pkCache.set(id, p!);
  return p!;
}
function writePick(id: string, p: Picklist) {
  pkCache.set(id, p);
  try {
    localStorage.setItem(PK + id, JSON.stringify(p));
  } catch {
    /* storage full */
  }
  pkSubs.forEach((f) => f());
}
let pickRemote: ((id: string, p: Picklist) => void) | null = null;
export const setPickRemoteHandler = (f: typeof pickRemote) => {
  pickRemote = f;
};
export const loadPick = (season: number, event: string) => readPick(pkId(season, event));
export function usePick(season: number, event: string): Picklist {
  const id = pkId(season, event);
  return useSyncExternalStore((f) => { pkSubs.add(f); return () => pkSubs.delete(f); }, () => readPick(id), defaultPick);
}
export function savePick(season: number, event: string, p: Picklist) {
  const id = pkId(season, event), next = { ...p, at: Date.now() };
  writePick(id, next);
  pickRemote?.(id, next);
}
/** A picklist from the team. Newest wins. */
export function applyRemotePick(id: string, p: Partial<Picklist>) {
  if (!p || typeof p.at !== 'number' || p.at <= (readPick(id).at ?? 0)) return;
  writePick(id, { ...defaultPick(), ...p });
}
export function localPicks(): [string, Picklist][] {
  const out: [string, Picklist][] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(PK)) out.push([k.slice(PK.length), readPick(k.slice(PK.length))]);
  }
  return out;
}

export function download(name: string, text: string, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
