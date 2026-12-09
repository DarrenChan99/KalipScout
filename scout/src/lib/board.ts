// Per-event team plan: who scouts which robot in which match, and how to find match videos.
// Saved on this device; with team sync on, leads edit it and every member's device receives it (sync.ts).
import { useSyncExternalStore } from 'react';

/** Where a day's livestream is, and one match whose start time in the video is known (to line up the rest). */
export interface VideoDay {
  url?: string; // overrides FTCScout's stream link for that day
  ref?: { match: string; at: number }; // `match` starts `at` seconds into the video
}
export interface VideoCfg {
  days: Record<string, VideoDay>; // by date, YYYY-MM-DD in the event's time zone
  links: Record<string, string>; // per-match video link (match short label → URL); wins over the stream
}
export interface Board {
  /** Match short label → scout names for [Red 1, Red 2, Blue 1, Blue 2]; '' = nobody. */
  assign: Record<string, string[]>;
  video: VideoCfg;
  at: number;
}

export const boardKey = (season: number, code: string) => `${season}_${code}`;
const storeKey = (k: string) => `kalipscout:board:${k}`;
const empty = (): Board => ({ assign: {}, video: { days: {}, links: {} }, at: 0 });

const cache = new Map<string, Board>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function read(k: string): Board {
  let b = cache.get(k);
  if (b) return b;
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(k)) || 'null');
    b = raw ? { ...empty(), ...raw, video: { days: {}, links: {}, ...raw.video } } : empty();
  } catch {
    b = empty();
  }
  cache.set(k, b!);
  return b!;
}
function write(k: string, b: Board) {
  cache.set(k, b);
  try {
    localStorage.setItem(storeKey(k), JSON.stringify(b));
  } catch {
    /* storage full */
  }
  emit();
}

window.addEventListener('storage', (e) => {
  if (e.key?.startsWith('kalipscout:board:')) {
    cache.delete(e.key.slice('kalipscout:board:'.length));
    emit();
  }
});

let remote: ((key: string, b: Board) => void) | null = null;
export const setBoardRemoteHandler = (f: typeof remote) => {
  remote = f;
};

export function useBoard(season: number, code: string): Board {
  const k = boardKey(season, code);
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => read(k),
  );
}

/** Change the plan on this device (and the team's, when this device is a lead). */
export function saveBoard(season: number, code: string, change: (b: Board) => Board) {
  const k = boardKey(season, code);
  const next = { ...change(read(k)), at: Date.now() };
  write(k, next);
  remote?.(k, next);
}

/** A plan received from the team. Newest wins. */
export function applyRemoteBoard(k: string, b: Partial<Board>) {
  if (!b || typeof b.at !== 'number' || b.at <= read(k).at) return;
  write(k, { ...empty(), ...b, video: { days: {}, links: {}, ...b.video } } as Board);
}
export const localBoards = () => {
  const out: [string, Board][] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith('kalipscout:board:')) out.push([k.slice(17), read(k.slice(17))]);
  }
  return out;
};

/** Names compare without case or extra spaces. */
export const sameName = (a: string, b: string) => !!a.trim() && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Spreads scouts over the matches: each match takes the scouts with the fewest assignments so far
 * (longest rest breaks ties), and a scout keeps the same robot position when they can.
 */
export function autoAssign(matches: string[], scouts: string[], from = 0): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const count = new Map(scouts.map((s) => [s, 0]));
  const last = new Map(scouts.map((s) => [s, -1]));
  const slotOf = new Map<string, number>();
  matches.forEach((m, i) => {
    if (i < from) return;
    const pick = [...scouts]
      .sort((a, b) => count.get(a)! - count.get(b)! || last.get(a)! - last.get(b)! || scouts.indexOf(a) - scouts.indexOf(b))
      .slice(0, 4);
    const row = ['', '', '', ''];
    // Keep each scout on the position they had, then fill the gaps.
    for (const s of pick) {
      const p = slotOf.get(s);
      if (p != null && !row[p]) row[p] = s;
    }
    for (const s of pick) {
      if (row.includes(s)) continue;
      const p = row.indexOf('');
      row[p] = s;
      slotOf.set(s, p);
    }
    for (const s of pick) {
      count.set(s, count.get(s)! + 1);
      last.set(s, i);
    }
    out[m] = row;
  });
  return out;
}
