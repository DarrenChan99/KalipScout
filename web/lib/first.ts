// Official FIRST FTC Events API (ftc-api.firstinspires.org), shaped like the FTCScout data the scout screens
// were built on. Pure fetch + mapping, no Next imports; caching lives in lib/live.ts.
import type { Alliance, EventHit, RawAlliance, RawEvent, RawMatch } from "../scout/lib/api.ts";
import type { ListEvent } from "../scout/lib/events.ts";
import { solve } from "../scout/lib/model.ts";

export type FEvent = {
  code: string; name: string; type: string; typeName: string; regionCode: string | null;
  venue: string | null; city: string | null; stateprov: string | null; liveStreamUrl: string | null;
  timezone: string | null; dateStart: string; dateEnd: string;
};
type FTeam = { teamNumber: number; nameShort: string };
export type FMatch = {
  description: string; tournamentLevel: string; series: number; matchNumber: number;
  startTime: string | null; actualStartTime: string | null; postResultTime: string | null;
  scoreRedFinal: number | null; scoreRedFoul: number | null; scoreRedAuto: number | null;
  scoreBlueFinal: number | null; scoreBlueFoul: number | null; scoreBlueAuto: number | null;
  teams: { teamNumber: number | null; station: string; noShow: boolean; dq: boolean }[];
};
export type FScore = { matchLevel: string; matchSeries: number; matchNumber: number; alliances: ({ alliance: Alliance } & Record<string, unknown>)[] };
// sortOrder1: ranking score (average RP; total RP before 2025). sortOrder2: first tiebreaker (average match points; TBP before 2025).
type FRank = { teamNumber: number; rank: number; wins: number; losses: number; ties: number; sortOrder1?: number; sortOrder2?: number; matchesPlayed?: number };

/** FIRST type code → the event type names the screens use. Anything listed counts as a competition. */
const TYPE: Record<string, string> = {
  "0": "NonAdvancement", "1": "LeagueMeet", "2": "Qualifier", "3": "LeagueTournament", "4": "Championship",
  "6": "FIRSTChampionship", "7": "SuperQualifier", "17": "Premier",
};
const isComp = (e: FEvent) => e.type in TYPE;
// Endgame and bonus-RP field names per season (FIRST's names, not FTCScout's).
const EG: Record<number, string> = { 2022: "endgamePoints", 2023: "endgamePoints", 2024: "endGamePoints", 2025: "teleopBasePoints", 2026: "teleopParkPoints" };
const RP: Record<number, string[]> = { 2025: ["movementRP", "goalRP", "patternRP"], 2026: ["swarmRP", "pollinator1RP", "pollinator2RP"] };

/** What to tell people when the FIRST API settings aren't filled in, or null when they are. */
export function missingKeys(env: Record<string, string | undefined> = process.env): string | null {
  const names = ["FTC_API_USER", "FTC_API_KEY"].filter((k) => !env[k]);
  return names.length ? `This server can't load real events. Missing settings: ${names.join(", ")}. Set them in web/.env.local (see .env.example), then restart.` : null;
}

async function get<T>(path: string): Promise<T | null> {
  const missing = missingKeys();
  if (missing) throw new Error(missing);
  const user = process.env.FTC_API_USER, key = process.env.FTC_API_KEY;
  const res = await fetch(`https://ftc-api.firstinspires.org/v2.0/${path}`, {
    headers: { authorization: `Basic ${btoa(`${user}:${key}`)}` },
  });
  if (res.status === 404) return null; // FIRST answers 404 for unknown events
  if (!res.ok) throw new Error(`FIRST API answered ${res.status} on ${path}`);
  return res.json() as Promise<T>;
}

/** Map over xs with at most n requests in flight (FIRST doesn't like bursts). */
async function pool<T, R>(xs: T[], n: number, f: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(xs.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < xs.length) { const k = i++; out[k] = await f(xs[k]); } }));
  return out;
}

/** FIRST gives event-local wall time with no offset; the screens expect UTC ISO. */
export function utc(local: string | null | undefined, tz: string | null): string | null {
  if (!local) return null;
  const guess = Date.parse(`${local}Z`);
  if (!tz || Number.isNaN(guess)) return Number.isNaN(guess) ? null : new Date(guess).toISOString();
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(guess).map((x) => [x.type, +x.value]));
  const off = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(guess / 1000) * 1000;
  // ponytail: offset taken at the guessed instant, so times within the offset of a DST switch are an hour out.
  return new Date(guess - off).toISOString();
}

const played = (m: FMatch) => m.postResultTime != null && m.scoreRedFinal != null && m.scoreBlueFinal != null;
const pts = (m: FMatch, a: Alliance) => {
  const o = a === "Red";
  // scoreXFoul is what alliance X committed, so it counts toward the other side's total.
  const total = (o ? m.scoreRedFinal : m.scoreBlueFinal) ?? 0;
  return { total, np: total - ((o ? m.scoreBlueFoul : m.scoreRedFoul) ?? 0), auto: (o ? m.scoreRedAuto : m.scoreBlueAuto) ?? 0 };
};
const key = (level: string, series: number, n: number) => `${level.startsWith("Q") ? "Q" : "P"}-${series}-${n}`;

/** FIRST responses → the FTCScout-shaped event the scout screens use (ids, stations, levels match FTCScout's). */
export function toEvent(season: number, e: FEvent, teams: FTeam[], sched: FMatch[], scores: FScore[], ranks: FRank[]): RawEvent {
  const brk = new Map(scores.map((s) => [key(s.matchLevel, s.matchSeries, s.matchNumber), s]));
  const rk = new Map(ranks.map((r) => [r.teamNumber, r]));
  const matches = sched.map((m): RawMatch => {
    const q = m.tournamentLevel === "QUALIFICATION", done = played(m);
    const b = brk.get(key(m.tournamentLevel, m.series, m.matchNumber));
    const side = (a: Alliance): RawAlliance => {
      const x = b?.alliances.find((y) => y.alliance === a), rp = RP[season];
      return { ...pts(m, a), eg: Number(x?.[EG[season]] ?? 0), ...(x && rp ? { rpA: !!x[rp[0]], rpB: !!x[rp[1]], rpC: !!x[rp[2]] } : {}) };
    };
    return {
      // ponytail: every playoff is DoubleElim; pre-2023 semis/finals show as "Match N".
      id: q ? m.matchNumber : 20000 + m.series * 1000 + m.matchNumber, matchNum: m.matchNumber, series: m.series,
      tournamentLevel: q ? "Quals" : "DoubleElim", description: m.description, hasBeenPlayed: done,
      scheduledStartTime: utc(m.startTime, e.timezone), actualStartTime: utc(m.actualStartTime, e.timezone),
      teams: m.teams.filter((t) => t.teamNumber != null).map((t) => ({
        teamNumber: t.teamNumber!, alliance: t.station.startsWith("Red") ? "Red" : "Blue",
        station: t.station.endsWith("1") ? "One" : "Two", noShow: t.noShow, dq: t.dq,
      })),
      scores: done ? { red: side("Red"), blue: side("Blue") } : null,
    };
  });
  const nums = teams.length ? teams.map((t) => t.teamNumber) : [...new Set(matches.flatMap((m) => m.teams.map((t) => t.teamNumber)))];
  const names = new Map(teams.map((t) => [t.teamNumber, t.nameShort?.trim() ?? ""]));
  return {
    season, code: e.code, name: e.name.trim(), start: e.dateStart.slice(0, 10), end: e.dateEnd.slice(0, 10),
    type: TYPE[e.type] ?? e.typeName, timezone: e.timezone ?? undefined, liveStreamURL: e.liveStreamUrl || null, livestreamsByDay: [],
    location: { venue: e.venue, city: e.city, state: e.stateprov },
    teams: nums.map((n) => {
      const r = rk.get(n);
      return { teamNumber: n, team: { name: names.get(n) ?? "" }, stats: r ? { rank: r.rank, wins: r.wins, losses: r.losses, ties: r.ties, rs: r.sortOrder1 ?? null, tb: r.sortOrder2 ?? null, mp: r.matchesPlayed ?? null } : null };
    }),
    matches,
  };
}

async function eventTeams(season: number, code: string): Promise<FTeam[]> {
  const out: FTeam[] = [];
  for (let p = 1, last = 1; p <= last; p++) {
    const d = await get<{ teams: FTeam[]; pageTotal: number }>(`${season}/teams?eventCode=${encodeURIComponent(code)}&page=${p}`);
    if (!d) break;
    out.push(...d.teams);
    last = d.pageTotal;
  }
  return out;
}

export async function fetchEvent(season: number, code: string): Promise<RawEvent | null> {
  const c = encodeURIComponent(code);
  const e = (await get<{ events: FEvent[] }>(`${season}/events?eventCode=${c}`))?.events?.[0];
  if (!e) return null;
  const opt = <T>(p: Promise<T | null>) => p.catch((err) => (console.warn(String(err)), null)); // breakdown/rankings are extras
  const [teams, q, p, sq, sp, rk] = await Promise.all([
    eventTeams(season, code),
    get<{ schedule: FMatch[] }>(`${season}/schedule/${c}/qual/hybrid`),
    get<{ schedule: FMatch[] }>(`${season}/schedule/${c}/playoff/hybrid`),
    opt(get<{ matchScores: FScore[] }>(`${season}/scores/${c}/qual`)),
    opt(get<{ matchScores: FScore[] }>(`${season}/scores/${c}/playoff`)),
    opt(get<{ rankings: FRank[] }>(`${season}/rankings/${c}`)),
  ]);
  return toEvent(season, e, teams, [...(q?.schedule ?? []), ...(p?.schedule ?? [])],
    [...(sq?.matchScores ?? []), ...(sp?.matchScores ?? [])], rk?.rankings ?? []);
}

export async function fetchEvents(season: number): Promise<FEvent[]> {
  return (await get<{ events: FEvent[] }>(`${season}/events`))?.events ?? [];
}

/** All words must appear in code, name or city; exact code first, then newest. */
export function search(evs: FEvent[], text: string): EventHit[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean), code = text.trim().toUpperCase();
  return evs
    .filter((e) => words.every((w) => `${e.code} ${e.name} ${e.city ?? ""}`.toLowerCase().includes(w)))
    .sort((a, b) => +(b.code === code) - +(a.code === code) || b.dateStart.localeCompare(a.dateStart))
    .slice(0, 12)
    .map((e) => ({ code: e.code, name: e.name.trim(), start: e.dateStart.slice(0, 10), type: TYPE[e.type] ?? e.typeName }));
}

/** A region's competitions with each one's registered teams. Region codes are prefixes (USCA covers USCANO…). */
export async function regionEvents(evs: FEvent[], season: number, region: string): Promise<ListEvent[]> {
  const mine = evs.filter((e) => isComp(e) && (region === "CMPIC" ? e.type === "6" : (e.regionCode ?? "").startsWith(region)));
  return pool(mine, 8, async (e) => ({
    code: e.code, name: e.name.trim(), start: e.dateStart.slice(0, 10), end: e.dateEnd.slice(0, 10), type: TYPE[e.type],
    city: [e.city, e.stateprov].filter(Boolean).join(", "), stream: e.liveStreamUrl || null,
    teams: (await eventTeams(season, e.code)).map((t) => ({ num: t.teamNumber, name: t.nameShort?.trim() ?? "" })),
  }));
}

/** Qual OPR per team at one event: [team, no-penalty OPR, auto OPR]. */
export function eventOpr(sched: FMatch[]): [number, number, number][] {
  const ms = sched.filter((m) => m.tournamentLevel === "QUALIFICATION" && played(m));
  const ids = [...new Set(ms.flatMap((m) => m.teams.flatMap((t) => (t.teamNumber == null ? [] : [t.teamNumber]))))];
  if (!ids.length) return [];
  const idx = new Map(ids.map((n, i) => [n, i])), N = ids.length;
  const A = Array.from({ length: N }, () => new Float64Array(N)), np = new Float64Array(N), auto = new Float64Array(N);
  for (const m of ms)
    for (const a of ["Red", "Blue"] as const) {
      const ts = m.teams.filter((t) => t.teamNumber != null && !t.noShow && t.station.startsWith(a)).map((t) => idx.get(t.teamNumber!)!);
      const s = pts(m, a);
      for (const i of ts) { np[i] += s.np; auto[i] += s.auto; for (const j of ts) A[i][j] += 1; }
    }
  for (let i = 0; i < N; i++) A[i][i] += 1e-3;
  const x = solve(A, np), y = solve(A, auto);
  return ids.map((n, i) => [n, x[i], y[i]]);
}

/** Per team: [season OPR, world rank, auto OPR, teleop+endgame OPR]. `active` = teams with any qual results. */
export type SeasonStats = { active: number; s: Record<number, [number, number, number, number]> };

/** Every started competition's quals → each team's best event OPR, ranked worldwide. ~450 FIRST calls mid-season. */
export async function seasonStats(evs: FEvent[], season: number, now = Date.now()): Promise<SeasonStats> {
  // ponytail: best single-event OPR (FTCScout-style quick stat); refetches every event on refresh, cache per event if FIRST complains.
  const started = evs.filter((e) => isComp(e) && Date.parse(e.dateStart) <= now);
  const best = new Map<number, [number, number]>();
  let failed = 0;
  await pool(started, 12, async (e) => {
    const d = await get<{ schedule: FMatch[] }>(`${season}/schedule/${encodeURIComponent(e.code)}/qual/hybrid`).catch(() => (failed++, null));
    for (const [n, np, auto] of eventOpr(d?.schedule ?? [])) if (!((best.get(n)?.[0] ?? -Infinity) >= np)) best.set(n, [np, auto]);
  });
  if (failed) console.warn(`season stats: ${failed}/${started.length} events failed to load`);
  if (failed > started.length / 10) throw new Error(`FIRST API: ${failed} of ${started.length} events failed`);
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const order = [...best].sort((a, b) => b[1][0] - a[1][0]);
  return { active: order.length || 1, s: Object.fromEntries(order.map(([n, [np, au]], i) => [n, [r1(np), i + 1, r1(au), r1(np - au)]])) };
}
