// Exact team numbers from FTCScout (https://ftcscout.org/api), on top of FIRST's data.
// FIRST's season data only splits out auto, and older seasons give only a rank, so for the teams on screen
// we ask FTCScout for what it has exactly: this season's OPR split into auto / teleop / endgame, last two
// seasons' world ranks, and rookie year. Also each day's livestream for an event. Everything here is an
// extra: if FTCScout is slow or down, the app keeps using FIRST's numbers.
import type { Stat } from './strength';

const API = 'https://api.ftcscout.org/graphql';

export async function gql<T>(query: string, variables: object = {}, ms = 20000): Promise<T> {
  const ctl = new AbortController();
  const kill = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }), signal: ctl.signal });
    if (!r.ok) throw new Error(`FTCScout answered ${r.status}`);
    const j = await r.json();
    if (j.errors?.length) throw new Error(String(j.errors[0].message));
    return j.data as T;
  } finally {
    clearTimeout(kill);
  }
}

// Per team, same layout as strength.ts Stat: [tot, rank, ranked, auto, dc, eg, rank-1, ranked-1, rank-2, ranked-2, rookieYear]
type Store = { at: number; s: Record<number, Stat> };
const key = (season: number) => `ftcscout:qs3:${season}`;
const FRESH = 6 * 3600_000;

export function readExact(season: number): Store {
  try {
    const v: Store | null = JSON.parse(localStorage.getItem(key(season)) || 'null');
    if (v && Date.now() - v.at < FRESH) return v;
  } catch { /* fall through */ }
  return { at: Date.now(), s: {} };
}

type QS = { tot: { value?: number; rank: number }; auto?: { value: number }; dc?: { value: number }; eg?: { value: number }; count: number } | null;
/** FTCScout's "dc" includes endgame in seasons where endgame is scored in teleop (auto + dc = total); take it out. */
function teleOnly(c: QS | undefined) {
  const tot = c?.tot.value, a = c?.auto?.value, dc = c?.dc?.value, eg = c?.eg?.value;
  if (tot == null || a == null || dc == null || eg == null) return dc ?? null;
  return Math.abs(a + dc - tot) < Math.abs(a + dc + eg - tot) ? Math.max(0, dc - eg) : dc; // tiny negatives are noise
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One loader at a time, so overlapping screens never hit FTCScout in parallel (it turns away bursts). */
let queue: Promise<unknown> = Promise.resolve();

/** Fill in FTCScout numbers for `nums`, 25 teams a request, calling `onBatch` with the store after each. */
export function loadExact(season: number, nums: number[], onBatch: (s: Record<number, Stat>) => void): Promise<void> {
  const run = queue.then(() => loadNow(season, nums, onBatch));
  queue = run.catch(() => undefined);
  return run;
}

async function loadNow(season: number, nums: number[], onBatch: (s: Record<number, Stat>) => void) {
  const store = readExact(season);
  const need = [...new Set(nums)].filter((n) => n > 0 && !(n in store.s));
  for (let i = 0; i < need.length; i += 25) {
    const part = need.slice(i, i + 25);
    const q = `{ ${part.map((n) => `t${n}: teamByNumber(number:${n}){ rookieYear `
      + `c: quickStats(season:${season}){ tot{ value rank } auto{ value } dc{ value } eg{ value } count } `
      + `p1: quickStats(season:${season - 1}){ tot{ rank } count } p2: quickStats(season:${season - 2}){ tot{ rank } count } }`).join(' ')} }`;
    let d: Record<string, { rookieYear: number | null; c: QS; p1: QS; p2: QS } | null> | null = null;
    for (const backoff of [0, 1500, 4000]) {
      if (backoff) await wait(backoff);
      try { d = await gql(q); break; } catch { /* FTCScout busy: try again */ }
    }
    if (!d) return; // FTCScout is down: keep FIRST's numbers
    for (const n of part) {
      const t = d[`t${n}`], c = t?.c;
      store.s[n] = [c?.tot.value ?? null, c?.tot.rank ?? null, c?.count ?? null, c?.auto?.value ?? null, teleOnly(c), c?.eg?.value ?? null,
        t?.p1?.tot.rank ?? null, t?.p1?.count ?? null, t?.p2?.tot.rank ?? null, t?.p2?.count ?? null, t?.rookieYear ?? null];
    }
    try { localStorage.setItem(key(season), JSON.stringify(store)); } catch { /* still usable this session */ }
    onBatch(store.s);
    await wait(250);
  }
}

/**
 * FIRST's row for a team, corrected with FTCScout's where it has them: this season's OPR and its exact
 * auto / teleop / endgame parts, past-season ranks, rookie year. FIRST fills whatever FTCScout lacks.
 */
export function overlay(first: Record<number, Stat>, exact: Record<number, Stat>): Record<number, Stat> {
  const out: Record<number, Stat> = { ...first };
  for (const [k, x] of Object.entries(exact)) {
    const n = +k, f = first[n] ?? [null, null, null, null, null, null, null, null, null, null, null];
    const cur = x[0] != null && x[1] != null && x[3] != null && x[4] != null && x[5] != null;
    out[n] = [
      ...(cur ? x.slice(0, 6) : f.slice(0, 6)),
      ...(x[6] != null ? x.slice(6, 8) : f.slice(6, 8)),
      ...(x[8] != null ? x.slice(8, 10) : f.slice(8, 10)),
      x[10] ?? f[10],
    ];
  }
  return out;
}

/** Each day's livestream for an event, when FTCScout knows them. */
export async function livestreamsByDay(season: number, code: string): Promise<{ day: string; liveStreamURL: string | null }[]> {
  const d = await gql<{ e: { livestreamsByDay: { day: string; liveStreamURL: string | null }[] } | null }>(
    'query($s:Int!,$c:String!){ e: eventByCode(season:$s,code:$c){ livestreamsByDay{ day liveStreamURL } } }', { s: season, c: code }, 8000);
  return (d.e?.livestreamsByDay ?? []).filter((x) => x.liveStreamURL);
}

export type TeamHit = { number: number; name: string; location: { city: string | null; state: string | null; country: string | null } | null };

/** Teams by number or name, for the home page search. */
export async function searchTeams(q: string): Promise<TeamHit[]> {
  const d = await gql<{ teamsSearch: TeamHit[] }>(
    'query($q:String!){ teamsSearch(searchText:$q, limit:8){ number name location{ city state country } } }', { q }, 8000);
  return d.teamsSearch ?? [];
}

export type TeamSeason = {
  number: number; name: string; rookieYear: number | null; location: { city: string | null; state: string | null } | null;
  stats: { opr: number; rank: number; of: number; auto: number; tele: number; eg: number } | null;
  events: { code: string; name: string; start: string }[];
};

/** One team's season at a glance: exact OPR and parts, world rank, and the events it went to. */
export async function teamSeason(n: number, season: number): Promise<TeamSeason | null> {
  const d = await gql<{ t: { number: number; name: string; rookieYear: number | null; location: TeamSeason['location']; quickStats: QS; events: { eventCode: string; event: { name: string; start: string } | null }[] } | null }>(
    `query($n:Int!,$s:Int!){ t: teamByNumber(number:$n){ number name rookieYear location{ city state }
      quickStats(season:$s){ tot{ value rank } auto{ value } dc{ value } eg{ value } count } events(season:$s){ eventCode event{ name start } } } }`,
    { n, s: season }, 10000);
  const t = d.t;
  if (!t) return null;
  const q = t.quickStats;
  return {
    number: t.number, name: t.name, rookieYear: t.rookieYear, location: t.location,
    stats: q?.tot.value != null ? { opr: q.tot.value, rank: q.tot.rank, of: q.count, auto: q.auto?.value ?? 0, tele: teleOnly(q) ?? 0, eg: q.eg?.value ?? 0 } : null,
    events: t.events.map((e) => ({ code: e.eventCode, name: e.event?.name ?? e.eventCode, start: e.event?.start ?? '' })).sort((a, b) => a.start.localeCompare(b.start)),
  };
}

// The season's top 100 teams by their best event OPR (FTCScout sorts every team-event; a team appears once per
// event, so read pages until 100 distinct teams). Cached a day. Used by the home page's UFO easter egg.
export type TopTeam = { number: number; name: string };
export async function topTeams(season: number): Promise<TopTeam[]> {
  const key = `ftcscout:top100b:${season}`;
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? 'null') as { at: number; t: TopTeam[] } | null;
    if (c && Date.now() - c.at < 864e5 && c.t.length) return c.t;
  } catch { /* bad cache */ }
  const page = (skip: number) => gql<{ tepRecords: { data: { data: { team: TopTeam } }[] } }>(
    `query($s:Int!,$k:Int!){tepRecords(season:$s,sortBy:"totalPointsNp",sortDir:Desc,skip:$k,take:50){data{data{team{number name}}}}}`, { s: season, k: skip })
    .then((r) => r.tepRecords.data.map((d) => d.data.team), () => [] as TopTeam[]);
  const seen = new Map<number, TopTeam>();
  for (let skip = 0; seen.size < 100 && skip < 1200; skip += 400) {
    const rows = (await Promise.all([0, 50, 100, 150, 200, 250, 300, 350].map((o) => page(skip + o)))).flat();
    if (!rows.length) break;
    for (const t of rows) if (seen.size < 100 && !seen.has(t.number)) seen.set(t.number, t);
  }
  const t = [...seen.values()];
  if (t.length) try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), t })); } catch { /* full */ }
  return t;
}

// ── Team history (the /teams/[number] page, like a Blue Alliance team page) ──────────────────────────────────
// FTCScout has every traditional season from 2019 on. Remote-only matches (2020–21) have no red/blue alliances,
// so those seasons list events and stats but only their in-person matches.
export const FIRST_HISTORY_SEASON = 2019;
export const fragFor = (s: number) => (s === 2020 || s === 2021 ? `${s}Trad` : `${s}`);

export type SeasonSummary = { season: number; opr: number | null; rank: number | null; of: number | null; events: number };
export type TeamInfo = {
  number: number; name: string; rookieYear: number | null; school: string | null; sponsors: string | null; website: string | null;
  location: { city: string | null; state: string | null; country: string | null } | null;
  seasons: SeasonSummary[]; // newest first; only seasons it competed in
};

/** The team plus a one-line summary of every season it played, in one request. */
export async function teamInfo(n: number, latest: number): Promise<TeamInfo | null> {
  const years: number[] = [];
  for (let s = latest; s >= FIRST_HISTORY_SEASON; s--) years.push(s);
  // activeTeamsCount is a root field, so it's asked for outside teamByNumber
  const rootCounts = years.map((s) => `c${s}: activeTeamsCount(season:${s})`).join(' ');
  const teamParts = years.map((s) => `q${s}: quickStats(season:${s}){ tot{ value rank } } e${s}: events(season:${s}){ eventCode }`).join(' ');
  const d = await gql<Record<string, unknown> & { t: (Record<string, unknown> & {
    number: number; name: string; rookieYear: number | null; schoolName: string | null; sponsors: string | null; website: string | null;
    location: TeamInfo['location'];
  }) | null }>(
    `query($n:Int!){ t: teamByNumber(number:$n){ number name rookieYear schoolName sponsors website location{ city state country } ${teamParts} } ${rootCounts} }`,
    { n }, 15000);
  const t = d.t;
  if (!t) return null;
  const seasons: SeasonSummary[] = [];
  for (const s of years) {
    if (t.rookieYear && s < t.rookieYear) continue;
    const q = t[`q${s}`] as { tot: { value: number; rank: number } } | null;
    const ev = (t[`e${s}`] as unknown[] | null)?.length ?? 0;
    if (!ev && !q) continue;
    seasons.push({ season: s, opr: q?.tot.value ?? null, rank: q?.tot.rank ?? null, of: (d[`c${s}`] as number | undefined) ?? null, events: ev });
  }
  return {
    number: t.number, name: t.name, rookieYear: t.rookieYear, school: t.schoolName || null, sponsors: t.sponsors || null,
    website: t.website || null, location: t.location, seasons,
  };
}

export type HistMatch = {
  key: string; label: string; level: string; order: number; played: boolean;
  red: number[]; blue: number[]; us: 'red' | 'blue'; surrogate: boolean;
  redScore: number | null; blueScore: number | null; redNp: number | null; blueNp: number | null;
  result: 'W' | 'L' | 'T' | null;
};
export type HistEvent = {
  code: string; name: string; start: string; end: string; type: string; where: string;
  rank: number | null; wins: number; losses: number; ties: number; rp: number | null;
  opr: { tot: number; auto: number; dc: number } | null;
  awards: { type: string; name: string }[]; matches: HistMatch[];
};
export type HistSeason = {
  season: number; opr: number | null; rank: number | null; auto: number | null; dc: number | null; count: number | null;
  events: HistEvent[]; awards: { event: string; type: string; name: string }[];
};

const LEVEL_ORDER: Record<string, number> = { Quals: 0, DoubleElim: 1, Semis: 1, Finals: 2 };
const matchLabel = (lvl: string, series: number, num: number) =>
  lvl === 'Quals' ? `Q${num}` : lvl === 'DoubleElim' ? `M${series}` : lvl === 'Semis' ? `SF${series}-${num}` : lvl === 'Finals' ? `F${num}` : `${lvl} ${series}-${num}`;
/** "DeansListFinalist" → "Deans List Finalist"; placement 1 is "Winner" for Inspire-style awards, else "2nd place" etc. */
export const awardName = (type: string, placement: number) => {
  if (type === 'Winner') return 'Winning Alliance';
  if (type === 'Finalist') return 'Finalist Alliance';
  const base = type.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^Deans List/, "Dean's List").replace(/ Award$/, '');
  const named = /(Winner|Finalist|Semifinalist)$/.test(base) ? base : `${base} Award`;
  return placement > 1 && !/Winner|Finalist/.test(base) ? `${named} · ${placement === 2 ? '2nd' : placement === 3 ? '3rd' : `${placement}th`}` : named;
};

/** Everything a team did in one season: per event its rank, record, OPR, awards and every match with scores. */
export async function teamHistorySeason(n: number, season: number): Promise<HistSeason> {
  const f = fragFor(season);
  type Al = { totalPoints: number; totalPointsNp: number } | null;
  const d = await gql<{ t: {
    quickStats: { tot: { value: number; rank: number }; auto: { value: number }; dc: { value: number }; count: number } | null;
    awards: { eventCode: string; type: string; placement: number }[];
    events: {
      eventCode: string;
      event: { name: string; start: string; end: string; type: string; location: { city: string | null; state: string | null; country: string | null } | null } | null;
      stats: { rank: number; wins: number; losses: number; ties: number; rp: number; opr: { totalPointsNp: number; autoPoints: number; dcPoints: number } } | null;
      matches: { alliance: 'Red' | 'Blue' | 'Solo'; surrogate: boolean; match: {
        id: number; tournamentLevel: string; series: number; matchNum: number; hasBeenPlayed: boolean;
        teams: { teamNumber: number; alliance: string }[]; scores: { red?: Al; blue?: Al } | null;
      } }[];
    }[];
  } | null }>(
    `query($n:Int!,$s:Int!){ t: teamByNumber(number:$n){
      quickStats(season:$s){ tot{ value rank } auto{ value } dc{ value } count }
      awards(season:$s){ eventCode type placement }
      events(season:$s){ eventCode event{ name start end type location{ city state country } }
        stats{ ... on TeamEventStats${f} { rank wins losses ties rp opr{ totalPointsNp autoPoints dcPoints } } }
        matches{ alliance surrogate match{ id tournamentLevel series matchNum hasBeenPlayed teams{ teamNumber alliance }
          scores{ ... on MatchScores${f} { red{ totalPoints totalPointsNp } blue{ totalPoints totalPointsNp } } } } } } } }`,
    { n, s: season }, 20000);
  const t = d.t;
  const evName = new Map(t?.events.map((e) => [e.eventCode, e.event?.name ?? e.eventCode]) ?? []);
  const events: HistEvent[] = (t?.events ?? []).map((e) => {
    const matches: HistMatch[] = e.matches
      .filter((m) => m.alliance === 'Red' || m.alliance === 'Blue')
      .map((m): HistMatch => {
        const x = m.match, us = m.alliance === 'Red' ? 'red' as const : 'blue' as const;
        const rs = x.scores?.red?.totalPoints ?? null, bs = x.scores?.blue?.totalPoints ?? null;
        const mine = us === 'red' ? rs : bs, theirs = us === 'red' ? bs : rs;
        return {
          key: `${x.id}`, label: matchLabel(x.tournamentLevel, x.series, x.matchNum), level: x.tournamentLevel,
          order: (LEVEL_ORDER[x.tournamentLevel] ?? 3) * 1e6 + x.series * 1e3 + x.matchNum,
          played: x.hasBeenPlayed && rs != null, us, surrogate: m.surrogate,
          red: x.teams.filter((p) => p.alliance === 'Red').map((p) => p.teamNumber),
          blue: x.teams.filter((p) => p.alliance === 'Blue').map((p) => p.teamNumber),
          redScore: rs, blueScore: bs, redNp: x.scores?.red?.totalPointsNp ?? null, blueNp: x.scores?.blue?.totalPointsNp ?? null,
          result: mine == null || theirs == null ? null : mine > theirs ? 'W' : mine < theirs ? 'L' : 'T',
        };
      })
      .sort((a, b) => a.order - b.order);
    const loc = e.event?.location;
    return {
      code: e.eventCode, name: e.event?.name ?? e.eventCode, start: e.event?.start ?? '', end: e.event?.end ?? '', type: e.event?.type ?? '',
      where: [loc?.city, loc?.state, loc?.country && loc.country !== 'USA' ? loc.country : null].filter(Boolean).join(', '),
      rank: e.stats?.rank ?? null, wins: e.stats?.wins ?? 0, losses: e.stats?.losses ?? 0, ties: e.stats?.ties ?? 0, rp: e.stats?.rp ?? null,
      opr: e.stats?.opr ? { tot: e.stats.opr.totalPointsNp, auto: e.stats.opr.autoPoints, dc: e.stats.opr.dcPoints } : null,
      awards: (t?.awards ?? []).filter((a) => a.eventCode === e.eventCode).map((a) => ({ type: a.type, name: awardName(a.type, a.placement) })),
      matches,
    };
  }).sort((a, b) => a.start.localeCompare(b.start));
  const q = t?.quickStats;
  return {
    season, opr: q?.tot.value ?? null, rank: q?.tot.rank ?? null, auto: q?.auto.value ?? null, dc: q?.dc.value ?? null, count: q?.count ?? null,
    events, awards: (t?.awards ?? []).map((a) => ({ event: evName.get(a.eventCode) ?? a.eventCode, type: a.type, name: awardName(a.type, a.placement) })),
  };
}


// ── World leaderboard (Teams tab) ────────────────────────────────────────────────────────────────────────────
// FTCScout has no team leaderboard, but tepRecords lists every team-at-an-event sorted by OPR (no penalties).
// A team's first row in that order is its best event, so dropping repeats gives the world ranking by season
// OPR, the same number the team history pages show. Fetched 200 records at a time (4 pages of 50 in parallel).
export type LeaderRow = {
  number: number; name: string; where: string; opr: number; auto: number;
  event: string; eventName: string; w: number; l: number; t: number;
};
export type LeaderChunk = { rows: LeaderRow[]; next: number; total: number; done: boolean };

export async function leaderboardChunk(season: number, skip: number): Promise<LeaderChunk> {
  const f = fragFor(season);
  type R = { tepRecords: { count: number; data: { data: {
    team: { number: number; name: string; location: { city: string | null; state: string | null; country: string | null } | null };
    event: { code: string; name: string };
    stats: { wins?: number; losses?: number; ties?: number; opr?: { totalPointsNp: number; autoPoints: number } } | null;
  } }[] } };
  const page = (k: number) => gql<R>(
    `query($s:Int!,$k:Int!){ tepRecords(season:$s, sortBy:"totalPointsNp", sortDir:Desc, skip:$k, take:50){ count data{ data{
      team{ number name location{ city state country } } event{ code name }
      stats{ ... on TeamEventStats${f} { wins losses ties opr{ totalPointsNp autoPoints } } } } } } }`,
    { s: season, k }, 20000);
  const pages = await Promise.all([0, 50, 100, 150].map((o) => page(skip + o)));
  const total = pages[0].tepRecords.count;
  const rows: LeaderRow[] = [];
  for (const p of pages) for (const { data: d } of p.tepRecords.data) {
    if (!d.stats?.opr) continue;
    const loc = d.team.location;
    rows.push({
      number: d.team.number, name: d.team.name,
      where: [loc?.city, loc?.country === 'USA' ? loc?.state : loc?.country].filter(Boolean).join(', '),
      opr: d.stats.opr.totalPointsNp, auto: d.stats.opr.autoPoints ?? 0,
      event: d.event.code, eventName: d.event.name, w: d.stats.wins ?? 0, l: d.stats.losses ?? 0, t: d.stats.ties ?? 0,
    });
  }
  return { rows, next: skip + 200, total, done: skip + 200 >= total };
}

/** How many teams competed in a season (for "of N teams"). */
export async function activeTeams(season: number): Promise<number | null> {
  return gql<{ n: number }>(`query($s:Int!){ n: activeTeamsCount(season:$s) }`, { s: season }).then((r) => r.n, () => null);
}
