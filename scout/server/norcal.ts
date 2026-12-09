// Reads NorCal FTC's qualifier status page and each event's registered-team list.
// FTCScout only gets team lists once FIRST publishes them, usually days before an event;
// norcalftc.org has registrations weeks earlier. The site sends no CORS headers, so this runs server-side.

export interface NorcalTeam { num: number; name: string }
export interface NorcalEvent {
  qt: number;          // the site's event id (qtnum)
  date: string;        // YYYY-MM-DD
  name: string;
  location: string;
  short: string;
  capacity: number;
  registered: string;  // e.g. "16 of 16"
  phase: string;
  url: string;         // public team-list page
  teams: NorcalTeam[];
}
export interface NorcalData { season: number; at: number; source: string; events: NorcalEvent[] }

const SITE = 'https://www.norcalftc.org';
const STATUS = `${SITE}/qualifying-tournament-status/`;
const UA = 'KalipScout (FTC scouting app)';

const text = (h: string) => h.replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&#0?39;|&#8217;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

function rows(html: string) {
  const a = html.search(/<table/i);
  if (a < 0) return [];
  const t = html.slice(a, html.slice(a).search(/<\/table>/i) + a);
  return t.split(/<tr[^>]*>/i).slice(1).map((r) => ({ raw: r, cells: [...r.matchAll(/<td[^>]*>([\s\S]*?)(?=<td|<\/tr>|$)/gi)].map((m) => text(m[1])) }));
}

async function get(url: string) {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r.text();
}

/** Season starts in September: the 2026 season runs Sep 2026 – Aug 2027. */
export function seasonNow(d = new Date()) { return d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1; }

export async function loadNorcal(): Promise<NorcalData> {
  const season = seasonNow();
  const events: NorcalEvent[] = [];
  for (const { raw, cells } of rows(await get(STATUS))) {
    const qt = Number(raw.match(/qtnum=(\d+)/)?.[1]);
    const [md, name, location, short, cap, , registered, phase] = cells;
    const m = md?.match(/^(\d{1,2})\/(\d{1,2})/);
    if (!qt || !m || !name) continue;
    const mo = Number(m[1]), y = mo >= 8 ? season : season + 1;
    events.push({
      qt, date: `${y}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`, name, location: location ?? '', short: short ?? '',
      capacity: Number(cap) || 0, registered: registered ?? '', phase: phase ?? '',
      url: `${SITE}/qualifying-tournament-team-list/?qtnum=${qt}`, teams: [],
    });
  }
  // Team lists, a few at a time to go easy on their server
  const todo = events.filter((e) => e.capacity > 0);
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (e) => {
      try {
        e.teams = rows(await get(e.url)).flatMap(({ cells }) => {
          const num = Number(cells[0]);
          return num > 0 ? [{ num, name: cells[1] ?? '' }] : [];
        });
      } catch { /* leave empty; the event still lists */ }
    }));
  }
  return { season, at: Date.now(), source: STATUS, events };
}

let memo: { at: number; p: Promise<NorcalData> } | null = null;
/** Shared, cached for 15 minutes per server instance. */
export function norcalCached(): Promise<NorcalData> {
  if (!memo || Date.now() - memo.at > 15 * 60_000) {
    const p = loadNorcal();
    memo = { at: Date.now(), p };
    p.catch(() => { if (memo?.p === p) memo = null; });
  }
  return memo.p;
}
