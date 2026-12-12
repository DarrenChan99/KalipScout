// Team sync through the app's Neon database (web /api/scout/sync), scoped to the signed-in member's team.
// Owner, admins and lead scouts are 'lead' (assignments, video plan; the server enforces it), members 'scout'. Sign-in off (scouting laptop): everyone 'lead'. Local-first: every change is saved on the device, queued, and sent when
// online; the device polls for everyone else's changes every 10 s while the tab is visible.
import { useSyncExternalStore } from 'react';
import { allEntries, applyRemotePick, importEntries, localPicks, setLocalChangeHandler, setPickRemoteHandler, type Entry } from './store';
import { applyRemoteBoard, localBoards, setBoardRemoteHandler } from './board';
import { loadTeam, type Member } from '../../lib/team-client';
import { pendingKey, resolveTeam, type Cached } from './syncKeys';
import { isDemoEvent, isDemoKey } from './sample';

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
  roster: Member[];
  me: string; // signed-in member's display name ('' when sign-in is off)
}

type Doc = { kind: 'entry' | 'board' | 'pick'; id: string; at: number; data: object };

const SEEDED = 'kalipscout:seeded', LAST_TEAM = 'kalipscout:team';
let PENDING = pendingKey(null); // per team once known (syncKeys.ts)
let CURSOR = 'kalipscout:cursor'; // per team once known: a device that switches teams starts that team from 0
const POLL_MS = 10_000;

let state: SyncState = { status: 'connecting', team: '', role: null, pending: 0, received: 0, lastSync: null, error: '', roster: [], me: '' };
const subs = new Set<() => void>();
const set = (p: Partial<SyncState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
export const useSync = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);

const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage full */ } };

const readQueue = (k: string): Record<string, Doc> => { try { return JSON.parse(get(k) || '{}'); } catch { return {}; } };
let pending: Record<string, Doc> = {};
const savePending = () => { put(PENDING, JSON.stringify(pending)); set({ pending: Object.keys(pending).length }); };
function queue(d: Doc) {
  pending[`${d.kind}:${d.id}`] = d;
  savePending();
  void flush();
}

/** 401: signed out or kicked. Stop polling, keep the queue (it sends after signing back in). 403: no team yet. */
function denied(r: Response) {
  if (r.status === 401) { set({ status: 'locked', error: "You've been signed out" }); stopPolling(); return true; }
  if (r.status === 403) { location.assign('/join'); return true; }
  return false;
}

let flushing = false;
async function flush() {
  if (flushing || state.status === 'locked' || !Object.keys(pending).length) return;
  flushing = true;
  const sent = { ...pending };
  try {
    const r = await fetch('/api/scout/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ docs: Object.values(sent) }) });
    if (denied(r)) return;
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
  if (state.status === 'locked') return;
  try {
    const r = await fetch(`/api/scout/sync?since=${Number(get(CURSOR)) || 0}`);
    if (denied(r)) return;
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

let timer = 0;
const onVisible = () => { if (document.visibilityState === 'visible') void poll(); };
const onOnline = () => void poll();
function stopPolling() {
  clearInterval(timer);
  document.removeEventListener('visibilitychange', onVisible);
  window.removeEventListener('online', onOnline);
}

let started = false;
/** Start syncing (once per page load). */
export async function resumeSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const t = await loadTeam();
  if (t.status === 401) return set({ status: 'locked', error: "You've been signed out" });
  if (t.status === 403) return location.assign('/join');
  const cached = (() => { try { return JSON.parse(get(LAST_TEAM) || 'null') as Cached | null; } catch { return null; } })();
  const r = resolveTeam(t, cached);
  if (r.cache) put(LAST_TEAM, JSON.stringify(r.cache));
  if (r.teamId) CURSOR = `kalipscout:cursor:${r.teamId}`;
  PENDING = pendingKey(r.teamId);
  pending = readQueue(PENDING);
  if (r.teamId && get(pendingKey(null))) {
    // Queue saved before sign-in existed (one team per device then): hand it to this team once.
    pending = { ...readQueue(pendingKey(null)), ...pending };
    try { localStorage.removeItem(pendingKey(null)); } catch { /* ignore */ }
    savePending();
  }
  set({ team: r.team, role: r.role, roster: t.members, me: r.me });
  // Demo scouting (the sample event) stays on this device.
  setLocalChangeHandler((e: Entry) => { if (!isDemoEvent(e.event)) queue({ kind: 'entry', id: e.id, at: e.at, data: e }); });
  setBoardRemoteHandler((k, b) => { if (!isDemoKey(k)) queue({ kind: 'board', id: k, at: b.at, data: b }); });
  setPickRemoteHandler((k, p) => { if (!isDemoKey(k)) queue({ kind: 'pick', id: k, at: p.at ?? Date.now(), data: p }); });
  // First run on this device: send everything it already has (the server keeps the newest per id).
  if (!get(SEEDED)) {
    for (const e of allEntries()) if (!isDemoEvent(e.event)) pending[`entry:${e.id}`] = { kind: 'entry', id: e.id, at: e.at, data: e };
    for (const [k, b] of localBoards()) if (b.at && !isDemoKey(k)) pending[`board:${k}`] = { kind: 'board', id: k, at: b.at, data: b };
    for (const [k, p] of localPicks()) if (p.at && !isDemoKey(k)) pending[`pick:${k}`] = { kind: 'pick', id: k, at: p.at, data: p };
    savePending();
    put(SEEDED, '1');
  }
  set({ pending: Object.keys(pending).length, received: allEntries().length });
  void poll();
  timer = window.setInterval(onVisible, POLL_MS);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
}

/** Kept for the views that call it; names travel inside each entry. */
export const syncName = (_name: string) => {};
