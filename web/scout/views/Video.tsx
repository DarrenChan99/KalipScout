// Match videos. FIRST lists each event's livestream and when each match actually started.
// Tell KalipScout where one match starts in the video, and every other match that day lines up from
// the start times. Leads can also paste a link for a single match.
import { useDemo } from '../lib/demo';
import { createContext, useContext, useMemo, useState } from 'react';
import type { MatchRow, Model } from '../lib/model';
import { saveBoard, useBoard, type Board } from '../lib/board';
import { syncConfigured, useSync } from '../lib/sync';
import { Card } from '../components/ui';
import { Select } from '../components/Select';

export interface Video {
  url: string; // opens in a new tab
  embed: string | null; // YouTube player URL, when it can play here
  exact: boolean; // jumps to the match (false = the day's stream from the start)
}

/** Date (YYYY-MM-DD) of a time in the event's time zone. */
export function dayOf(ms: number, tz?: string) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

/** YouTube video id and start time (seconds) from any common YouTube link. */
export function parseYouTube(url: string): { id: string; t: number | null } | null {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.replace(/^www\.|^m\./, '');
    let id = '';
    if (host === 'youtu.be') id = u.pathname.slice(1);
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = u.searchParams.get('v') ?? u.pathname.match(/^\/(?:live|embed|shorts)\/([^/?]+)/)?.[1] ?? '';
    }
    if (!/^[\w-]{6,}$/.test(id)) return null;
    const t = u.searchParams.get('t') ?? u.searchParams.get('start');
    return { id, t: t ? parseTime(t) : null };
  } catch {
    return null;
  }
}

/** "1:02:03", "62:03", "3723", "1h2m3s" → seconds. */
export function parseTime(s: string): number | null {
  const x = s.trim();
  if (!x) return null;
  const hms = x.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (hms && (hms[1] || hms[2] || hms[3])) return (+(hms[1] ?? 0)) * 3600 + (+(hms[2] ?? 0)) * 60 + +(hms[3] ?? 0);
  const parts = x.split(':').map(Number);
  if (parts.some((n) => !isFinite(n) || n < 0) || parts.length > 3) return null;
  return parts.reduce((a, n) => a * 60 + n, 0);
}
export const showTime = (sec: number) => {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s).padStart(2, '0')}`;
};

const when = (m: MatchRow) => m.actual ?? m.sched;

/** The day's stream link: the lead's override, else FIRST's. */
export function streamFor(model: Model, board: Board, day: string) {
  return board.video.days[day]?.url || model.ev.livestreamsByDay?.find((d) => d.day === day)?.liveStreamURL || model.ev.liveStreamURL || '';
}

export function videoFor(model: Model, board: Board, m: MatchRow): Video | null {
  const own = board.video.links[m.short];
  if (own) {
    const yt = parseYouTube(own);
    return { url: own, embed: yt ? embedUrl(yt.id, yt.t) : null, exact: true };
  }
  const t = when(m);
  if (!m.played || t == null) return null;
  const day = dayOf(t, model.ev.timezone);
  const stream = streamFor(model, board, day);
  if (!stream) return null;
  const yt = parseYouTube(stream);
  const ref = board.video.days[day]?.ref;
  const refMatch = ref && model.matches.find((x) => x.short === ref.match);
  // Line up from the reference match: same gap in the video as between the real start times.
  // Start 5 s early so the start of the match is in view.
  if (yt && ref && refMatch?.actual && m.actual) {
    const start = Math.max(0, Math.round(ref.at + (m.actual - refMatch.actual) / 1000 - 5));
    return { url: `https://www.youtube.com/watch?v=${yt.id}&t=${start}s`, embed: embedUrl(yt.id, start), exact: true };
  }
  return { url: stream, embed: yt ? embedUrl(yt.id, yt.t) : null, exact: false };
}
const embedUrl = (id: string, start: number | null) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ''}`;

/** Lets any match row open the player. */
export const PlayContext = createContext<(m: MatchRow) => void>(() => undefined);
export const usePlay = () => useContext(PlayContext);

/** Leads (or anyone, without team sync) can change the team plan. */
export function useCanEdit() {
  const s = useSync();
  const demo = useDemo();
  return demo || !syncConfigured || s.status === 'off' || s.role === 'lead';
}

/** Floating player, bottom right, so the match list stays in view. */
export function VideoPlayer({ model, m, onClose }: { model: Model; m: MatchRow; onClose: () => void }) {
  const board = useBoard(model.ev.season, model.ev.code);
  const v = videoFor(model, board, m);
  const canEdit = useCanEdit();
  const [link, setLink] = useState('');
  const [editing, setEditing] = useState(false);
  return (
    <aside className="player" aria-label={`Video of ${m.label}`}>
      <div className="player-head">
        <b>{m.label}</b>
        <span className="muted small">
          <span className="red">{m.red.join(' · ')}</span> vs <span className="blue">{m.blue.join(' · ')}</span>
        </span>
        <span className="grow-space" />
        {v && <a className="ghost small btnlike" href={v.url} target="_blank" rel="noreferrer">Open ↗</a>}
        <button className="ghost small" onClick={onClose} aria-label="Close video">✕</button>
      </div>
      {v?.embed ? (
        <iframe key={v.embed} src={v.embed} title={`${m.label} video`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      ) : v ? (
        <p className="muted pad">This stream can't play inside KalipScout. Use <b>Open</b> to watch it on its site.</p>
      ) : (
        <p className="muted pad">No video for this match yet.</p>
      )}
      {v && !v.exact && <p className="muted small pad">This is the whole day's stream. Set the match timing under <b>Match videos</b> to jump straight to each match.</p>}
      {canEdit && (editing ? (
        <form className="pad row" onSubmit={(e) => { e.preventDefault(); saveBoard(model.ev.season, model.ev.code, (b) => ({ ...b, video: { ...b.video, links: { ...b.video.links, [m.short]: link.trim() } } })); setEditing(false); }}>
          <input className="grow" value={link} onChange={(e) => setLink(e.target.value)} placeholder={`Video link for ${m.short}`} />
          <button className="primary small" disabled={!/^https?:\/\//.test(link.trim())}>Save</button>
          {board.video.links[m.short] && <button type="button" className="ghost small" onClick={() => { saveBoard(model.ev.season, model.ev.code, (b) => { const links = { ...b.video.links }; delete links[m.short]; return { ...b, video: { ...b.video, links } }; }); setEditing(false); }}>Use stream</button>}
        </form>
      ) : <button className="link small pad" onClick={() => { setLink(board.video.links[m.short] ?? ''); setEditing(true); }}>Wrong video? Set a link for {m.short}</button>)}
    </aside>
  );
}

/** Per-day stream and timing. One known match start per day lines up the rest. */
export function VideoSetup({ model }: { model: Model }) {
  const board = useBoard(model.ev.season, model.ev.code);
  const canEdit = useCanEdit();
  const days = useMemo(() => {
    const out = new Map<string, MatchRow[]>();
    for (const m of model.matches) {
      const t = when(m);
      if (t == null) continue;
      const d = dayOf(t, model.ev.timezone);
      out.set(d, [...(out.get(d) ?? []), m]);
    }
    return [...out.entries()];
  }, [model]);
  const withVideo = model.matches.filter((m) => videoFor(model, board, m)?.exact).length;
  const playedN = model.matches.filter((m) => m.played).length;
  return (
    <Card>
      <details>
        <summary>Match videos <span className="muted small">· {withVideo} of {playedN} played matches line up</span></summary>
        {!days.length ? <p className="muted">FIRST has no match times for this event yet, so videos can't line up. You can still set a link per match from its ▶ button.</p> : (
          <>
            <p className="muted">FIRST gives the livestream and when each match started. Find any one match in the video, enter where it starts, and every other match that day lines up. Works for YouTube streams.{!canEdit && ' Only lead scouts and admins can change this.'}</p>
            {days.map(([day, ms]) => <DaySetup key={day} model={model} board={board} day={day} matches={ms} canEdit={canEdit} />)}
          </>
        )}
      </details>
    </Card>
  );
}

function DaySetup({ model, board, day, matches, canEdit }: { model: Model; board: Board; day: string; matches: MatchRow[]; canEdit: boolean }) {
  const cfg = board.video.days[day] ?? {};
  const stream = streamFor(model, board, day);
  const timed = matches.filter((m) => m.actual);
  const [url, setUrl] = useState(cfg.url ?? '');
  const [match, setMatch] = useState(cfg.ref?.match ?? timed[0]?.short ?? '');
  const [at, setAt] = useState(cfg.ref ? showTime(cfg.ref.at) : '');
  // A pasted YouTube link with a time (Share → Start at) fills in the time.
  const yt = parseYouTube(at);
  const sec = yt?.t ?? parseTime(at);
  const save = (day: string, patch: Partial<{ url: string; ref: { match: string; at: number } | undefined }>) =>
    saveBoard(model.ev.season, model.ev.code, (b) => ({ ...b, video: { ...b.video, days: { ...b.video.days, [day]: { ...b.video.days[day], ...patch } } } }));
  const label = new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  return (
    <div className="dayset">
      <h3>{label} <span className="muted small">· {matches.length} matches{cfg.ref ? ` · lined up from ${cfg.ref.match}` : ''}</span></h3>
      <div className="row">
        <label className="grow">Stream
          {canEdit ? <input value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => url !== (cfg.url ?? '') && save(day, { url: url.trim() || undefined })} placeholder={stream || 'Paste the YouTube stream link'} />
            : <span className="val">{stream ? <a href={stream} target="_blank" rel="noreferrer">{stream}</a> : 'None listed'}</span>}
        </label>
      </div>
      {canEdit && !!timed.length && (
        <form className="row" onSubmit={(e) => { e.preventDefault(); if (sec != null) save(day, { ref: { match, at: sec } }); }}>
          <label>Match
            <Select value={match} onChange={(e) => setMatch(e.target.value)}>{timed.map((m) => <option key={m.key} value={m.short}>{m.label}</option>)}</Select>
          </label>
          <label className="grow">starts in the video at
            <input value={at} onChange={(e) => setAt(e.target.value)} placeholder="h:mm:ss, or a YouTube link with the time" />
          </label>
          <button className="primary" disabled={sec == null || !match}>Line up</button>
          {cfg.ref && <button type="button" className="ghost" onClick={() => { save(day, { ref: undefined }); setAt(''); }}>Clear</button>}
        </form>
      )}
      {!timed.length && <p className="muted small">No actual start times for this day yet.</p>}
    </div>
  );
}
