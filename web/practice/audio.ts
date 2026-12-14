// The team's match track (public/sounds/match.mp3) and the screen wake lock for live practice runs.
// Match 0:00 is 4.0 s into the file (3·2·1 beeps at 1-3 s; cues measured in specs/013-practice-cycles/research.md),
// so the clock and the track stay in step by seeking to matchT + OFFSET on every start and resume.
const SRC = '/sounds/match.mp3';
const OFFSET = 4.0;

let el: HTMLAudioElement | null = null;
let stopTimer = 0;
let muted = false;
const track = () => (el ??= Object.assign(new Audio(SRC), { preload: 'auto' }));

export const isMuted = () => muted;
export function setMuted(m: boolean) { muted = m; if (m) track().pause(); }

/** Start the track at match time `t` (call from a tap so iOS allows it). */
export function playAt(t: number) {
  clearTimeout(stopTimer);
  if (muted) return;
  const a = track();
  try { a.currentTime = Math.max(0, t + OFFSET); } catch { /* not loaded yet: plays from the start */ }
  void a.play().catch(() => {});
}
export function pause() { clearTimeout(stopTimer); el?.pause(); }
/** Let a cue finish (the auto-end buzzer), then stop. */
export function pauseAfter(ms: number) { clearTimeout(stopTimer); stopTimer = window.setTimeout(() => el?.pause(), ms); }

let lock: { release: () => Promise<void> } | null = null;
export async function keepAwake(on: boolean) {
  try {
    if (on && !lock) lock = await (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null;
    if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; /* not supported or denied: the run still works */ }
}
