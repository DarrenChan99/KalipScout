// Team sync through the app's Neon database (web /api/scout/sync). Everyone behind the site password
// is on the team and can edit. Local-first: every change is saved on the device, queued, and sent when
// online; the device polls for everyone else's changes every 10 s while the tab is visible.
import { useSyncExternalStore } from 'react';
import { allEntries, applyRemotePick, importEntries, localPicks, setLocalChangeHandler, setPickRemoteHandler, type Entry } from './store';
import { applyRemoteBoard, localBoards, setBoardRemoteHandler } from './board';

export const syncConfigured = true;

export type Role = 'scout' | 'lead';
export type SyncStatus = 'off' | 'connecting' | 'live' | 'offline' | 'error' | 'locked';
export interface SyncState {
  status: SyncStatus;
  team: string;
  role: Role | null;
  pending: number; // saved on this device, not yet confirmed by the server
  received: number; // scouting entries this device has (its own plus everyone's)
  lastSync: number | null;
  error: string;
  roster: never[];
}

type Doc = { kind: 'entry' | 'board' | 'pick'; id: string; at: number; data: object };

const PENDING = 'kalipscout:pending', CURSOR = 'kalipscout:cursor', SEEDED = 'kalipscout:seeded';
const POLL_MS = 10_000;

let state: SyncState = { status: 'connecting', team: '', role: 'lead', pending: 0, received: 0, lastSync: null, error: '', roster: [] };
const subs = new Set<() => void>();
const set = (p: Partial<SyncState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
export const useSync = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage full */ } };

let pending: Record<string, Doc> = (() => { try { return JSON.parse(get(PENDING) || '{}'); } catch { return {}; } })();
const savePending = () => { put(PENDING, JSON.stringify(pending)); set({ pending: Object.keys(pending).length }); };
function queue(d: Doc) {
  pending[`${d.kind}:${d.id}`] = d;
  savePending();
  void flush();
}

let flushing = false;
async function flush() {
  if (flushing || !Object.keys(pending).length) return;
  flushing = true;
  const sent = { ...pending };
  try {
    const r = await fetch('/api/scout/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ docs: Object.values(sent) }) });
    if (!r.ok) throw new Error(r.status === 503 ? 'No database on this server' : `Sync failed (${r.status})`);
    // Drop what was confirmed, unless it changed again while sending.
    for (const [k, d] of Object.entries(sent)) if (pending[k]?.at === d.at) delete pending[k];
    savePending();
    set({ status: 'live', error: '', lastSync: Date.now() });
  } catch (e) {
    set({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message });
  } finally {
    flushing = false;
  }
}

async function poll() {
  try {
    const r = await fetch(`/api/scout/sync?since=${Number(get(CURSOR)) || 0}`);
    if (!r.ok) throw new Error(r.status === 503 ? 'No database on this server' : `Sync failed (${r.status})`);
    const { docs, cursor } = (await r.json()) as { docs: Doc[]; cursor: number };
    importEntries(docs.filter((d) => d.kind === 'entry').map((d) => d.data));
    for (const d of docs) {
      if (d.kind === 'board') applyRemoteBoard(d.id, d.data);
      if (d.kind === 'pick') applyRemotePick(d.id, d.data);
    }
    put(CURSOR, String(cursor));
    set({ status: 'live', error: '', lastSync: Date.now(), received: allEntries().length });
    await flush();
  } catch (e) {
    set({ status: navigator.onLine ? 'error' : 'offline', error: (e as Error).message });
  }
}

let started = false;
/** Start syncing (once per page load). */
export function resumeSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  setLocalChangeHandler((e: Entry) => queue({ kind: 'entry', id: e.id, at: e.at, data: e }));
  setBoardRemoteHandler((k, b) => queue({ kind: 'board', id: k, at: b.at, data: b }));
  setPickRemoteHandler((k, p) => queue({ kind: 'pick', id: k, at: p.at ?? Date.now(), data: p }));
  // First run on this device: send everything it already has (the server keeps the newest per id).
  if (!get(SEEDED)) {
    for (const e of allEntries()) pending[`entry:${e.id}`] = { kind: 'entry', id: e.id, at: e.at, data: e };
    for (const [k, b] of localBoards()) if (b.at) pending[`board:${k}`] = { kind: 'board', id: k, at: b.at, data: b };
    for (const [k, p] of localPicks()) if (p.at) pending[`pick:${k}`] = { kind: 'pick', id: k, at: p.at, data: p };
    savePending();
    put(SEEDED, '1');
  }
  set({ pending: Object.keys(pending).length, received: allEntries().length });
  void poll();
  setInterval(() => { if (document.visibilityState === 'visible') void poll(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void poll(); });
  window.addEventListener('online', () => void poll());
}

/** Kept for the views that call it; names travel inside each entry. */
export const syncName = (_name: string) => {};
