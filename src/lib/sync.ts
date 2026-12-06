// Team access and automatic sync through Firebase Cloud Firestore.
//
// A team has two passcodes:
// - Scout passcode: lets a device send scouting entries. Scouts see only their own entries.
// - Lead passcode: opens the main aggregation, where every scout's entries arrive automatically.
// The database rules (firestore.rules) enforce this; the app can't get around it.
// Passcodes never leave the device: only a salted SHA-256 hash is sent.
// Offline, Firestore queues uploads on the device and sends them when the connection returns.
// Setup steps: SYNC-SETUP.md. Config: .env.local (VITE_FIREBASE_*).
import { useSyncExternalStore } from 'react';
import type { Firestore, Unsubscribe } from 'firebase/firestore';
import type { Auth } from 'firebase/auth';
import { allEntries, importEntries, setLocalChangeHandler, type Entry } from './store';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};
export const syncConfigured = !!(config.apiKey && config.projectId && config.appId);

export type Role = 'scout' | 'lead';
export type SyncStatus = 'off' | 'connecting' | 'live' | 'offline' | 'error' | 'locked';
export interface SyncState {
  status: SyncStatus;
  team: string;
  role: Role | null;
  pending: number; // saved on this device, not yet confirmed by the cloud
  received: number; // entries visible from the cloud (lead: everyone's)
  lastSync: number | null;
  error: string;
}

const TEAM_KEY = 'kalipscout:team';
let state: SyncState = { status: 'off', team: read(TEAM_KEY), role: null, pending: 0, received: 0, lastSync: null, error: '' };
const subs = new Set<() => void>();
const set = (p: Partial<SyncState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
export const useSync = () =>
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);

function read(k: string) {
  try { return localStorage.getItem(k) ?? ''; } catch { return ''; }
}

export const validTeam = (t: string) => /^[A-Za-z0-9-]{4,40}$/.test(t);
export const validPass = (p: string) => p.length >= 6;

/** Salted SHA-256 (hex) of a passcode. The salt ties it to the team so equal passcodes differ across teams. */
export async function hashPass(team: string, pass: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`kalipscout:${team}:${pass}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Which local entries the cloud is missing or has an older copy of. */
export function planUploads(local: Entry[], remote: Entry[]): Entry[] {
  const r = new Map(remote.map((e) => [e.id, e.at]));
  return local.filter((e) => (r.get(e.id) ?? -1) < e.at);
}

// Firestore refuses `undefined` values; JSON round-trip drops them.
const clean = (e: Entry, uid: string) => ({ ...JSON.parse(JSON.stringify(e)), uid: e.uid ?? uid });

// --- Firebase handles, loaded only when sync is used -------------------------------------------
type FS = typeof import('firebase/firestore');
let fb: { fs: FS; db: Firestore; auth: Auth } | null = null;

async function firebase() {
  if (fb) return fb;
  const [{ initializeApp, getApps }, authMod, fs] = await Promise.all([
    import('firebase/app'), import('firebase/auth'), import('firebase/firestore'),
  ]);
  const app = getApps()[0] ?? initializeApp(config);
  let db: Firestore;
  try {
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch {
    db = fs.getFirestore(app);
  }
  const auth = authMod.getAuth(app);
  await authMod.setPersistence(auth, authMod.browserLocalPersistence).catch(() => undefined);
  await auth.authStateReady();
  if (!auth.currentUser) await authMod.signInAnonymously(auth);
  fb = { fs, db, auth };
  return fb;
}

const MESSAGES: Record<string, string> = {
  'permission-denied': 'Access denied. The passcode may have been changed; enter the current one.',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Firebase rejected the API key. Re-copy the values into .env.local (SYNC-SETUP.md step 4).',
  'auth/admin-restricted-operation': 'Anonymous sign-in is off in Firebase. Turn it on (SYNC-SETUP.md step 2).',
  'auth/operation-not-allowed': 'Anonymous sign-in is off in Firebase. Turn it on (SYNC-SETUP.md step 2).',
  'auth/configuration-not-found': "Firebase Authentication isn't set up for this project yet (SYNC-SETUP.md step 2).",
  'auth/network-request-failed': "No connection right now. Sync will start when you're back online.",
};
const codeOf = (e: unknown) => (e as { code?: string }).code ?? '';
const message = (e: unknown) => MESSAGES[codeOf(e)] ?? ((e as Error).message || 'Something went wrong.');

function fail(e: unknown) {
  const code = codeOf(e);
  // Membership no longer valid (passcode changed): ask for the passcode again.
  if (code === 'permission-denied') {
    stopListening();
    set({ status: 'locked', role: null, error: MESSAGES['permission-denied'] });
    return;
  }
  set({ status: 'error', error: message(e) });
  if (code === 'auth/network-request-failed' && state.team)
    window.addEventListener('online', () => connect(state.team), { once: true });
}

// --- Public actions --------------------------------------------------------------------------------

/** Lead: create a new team with its two passcodes, then join it as lead. */
export async function setupTeam(team: string, scoutPass: string, leadPass: string, name: string) {
  if (!syncConfigured) return { ok: false, error: 'Firebase is not set up for this app yet (see SYNC-SETUP.md).' };
  if (!validTeam(team)) return { ok: false, error: 'Team ID: 4–40 letters, digits or dashes.' };
  if (!validPass(scoutPass) || !validPass(leadPass)) return { ok: false, error: 'Passcodes need at least 6 characters.' };
  if (scoutPass === leadPass) return { ok: false, error: 'Use different scout and lead passcodes.' };
  try {
    const { fs, db, auth } = await firebase();
    const [scoutHash, leadHash] = await Promise.all([hashPass(team, scoutPass), hashPass(team, leadPass)]);
    await fs.setDoc(fs.doc(db, 'teams', team), { scoutHash, leadHash, createdBy: auth.currentUser!.uid, createdAt: Date.now() });
  } catch (e) {
    if (codeOf(e) === 'permission-denied') return { ok: false, error: 'That team ID is already taken. Join it with a passcode, or pick another ID.' };
    return { ok: false, error: message(e) };
  }
  return joinTeam(team, leadPass, name);
}

/** Anyone: join a team with the scout or lead passcode. */
export async function joinTeam(team: string, pass: string, name: string) {
  if (!syncConfigured) return { ok: false, error: 'Firebase is not set up for this app yet (see SYNC-SETUP.md).' };
  if (!validTeam(team)) return { ok: false, error: 'Team ID: 4–40 letters, digits or dashes.' };
  try {
    const { fs, db, auth } = await firebase();
    const passHash = await hashPass(team, pass);
    await fs.setDoc(fs.doc(db, 'teams', team, 'members', auth.currentUser!.uid), { passHash, name: name || '', joinedAt: Date.now() });
  } catch (e) {
    if (codeOf(e) === 'permission-denied') return { ok: false, error: 'Wrong team ID or passcode.' };
    return { ok: false, error: message(e) };
  }
  try { localStorage.setItem(TEAM_KEY, team); } catch { /* ignore */ }
  await connect(team);
  return { ok: true, error: '' };
}

/** Lead: change both passcodes. Every other device must re-enter a passcode afterwards. */
export async function changePasscodes(scoutPass: string, leadPass: string, name: string) {
  const team = state.team;
  if (!validPass(scoutPass) || !validPass(leadPass)) return { ok: false, error: 'Passcodes need at least 6 characters.' };
  if (scoutPass === leadPass) return { ok: false, error: 'Use different scout and lead passcodes.' };
  try {
    const { fs, db } = await firebase();
    const [scoutHash, leadHash] = await Promise.all([hashPass(team, scoutPass), hashPass(team, leadPass)]);
    await fs.updateDoc(fs.doc(db, 'teams', team), { scoutHash, leadHash });
  } catch (e) {
    return { ok: false, error: message(e) };
  }
  return joinTeam(team, leadPass, name); // keep this device in, as lead
}

let unsub: Unsubscribe | null = null;
let run = 0;
function stopListening() {
  run++;
  unsub?.();
  unsub = null;
  setLocalChangeHandler(null);
}

/** Start syncing for a team this device already joined. Works out the role from what the rules allow. */
export async function connect(team: string) {
  if (!syncConfigured || !team) return;
  stopListening();
  const my = run;
  set({ status: 'connecting', team, error: '' });
  try {
    const { fs, db, auth } = await firebase();
    const uid = auth.currentUser!.uid;
    const col = fs.collection(db, 'teams', team, 'entries');

    // Lead if the rules let us read everyone's entries; otherwise scout.
    let role: Role = 'scout';
    try {
      await fs.getDocsFromServer(fs.query(col, fs.limit(1)));
      role = 'lead';
    } catch (e) {
      if (codeOf(e) !== 'permission-denied') throw e;
      // Not a lead. Check we're still a member at all.
      await fs.getDocsFromServer(fs.query(col, fs.where('uid', '==', uid), fs.limit(1)));
    }
    if (my !== run) return;

    const q = role === 'lead' ? fs.query(col) : fs.query(col, fs.where('uid', '==', uid));
    let first = true;
    unsub = fs.onSnapshot(q, { includeMetadataChanges: true }, (snap) => {
      const remote = snap.docs.map((d) => d.data() as Entry);
      importEntries(remote);
      if (first && !snap.metadata.fromCache) {
        first = false;
        // Upload anything this device saved before joining, or while offline.
        const mine = allEntries().filter((e) => !e.uid || e.uid === uid || role === 'lead');
        for (const e of planUploads(mine, remote)) fs.setDoc(fs.doc(col, e.id), clean(e, uid)).catch(fail);
      }
      set({
        status: snap.metadata.fromCache ? 'offline' : 'live',
        role,
        pending: snap.docs.filter((d) => d.metadata.hasPendingWrites).length,
        received: snap.size,
        lastSync: snap.metadata.fromCache ? state.lastSync : Date.now(),
        error: '',
      });
    }, fail);
    setLocalChangeHandler((e) => { fs.setDoc(fs.doc(col, e.id), clean(e, uid)).catch(fail); });
    set({ role });
  } catch (e) {
    fail(e);
  }
}

/** Leave the team on this device. Local scouting stays on the device. */
export async function leaveTeam() {
  const team = state.team;
  stopListening();
  try { localStorage.removeItem(TEAM_KEY); } catch { /* ignore */ }
  set({ status: 'off', team: '', role: null, pending: 0, received: 0, error: '' });
  if (fb && team) {
    const { fs, db, auth } = fb;
    await fs.deleteDoc(fs.doc(db, 'teams', team, 'members', auth.currentUser!.uid)).catch(() => undefined);
  }
}

/** On app start: reconnect if this device joined a team before. */
export function resumeSync() {
  if (syncConfigured && state.team) connect(state.team);
}
