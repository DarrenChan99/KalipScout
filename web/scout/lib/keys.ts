// Scouting keyboard shortcuts. Each phase gets a row of the keyboard, under the left hand, top to bottom in match order.
import { useEffect, useRef } from 'react';
import type { Field, Phase } from './games';

const ROWS: Record<Phase, string> = { auto: 'qwert', tele: 'asdfg', eg: 'zxcv' };

/** The key for each form field: auto Q W E…, teleop A S D…, endgame Z X C…. Fields past the end of a row get none. */
export function fieldKeys(fields: Pick<Field, 'id' | 'phase'>[]): Record<string, string> {
  const n: Record<Phase, number> = { auto: 0, tele: 0, eg: 0 };
  return Object.fromEntries(fields.map((f) => [f.id, ROWS[f.phase][n[f.phase]++]]).filter(([, k]) => k));
}

type Press = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat'>;
/** Which shortcut a key press is, or null. `typing`: focus is in a text box, where only save and Esc count. */
export function shortcut(e: Press, typing: boolean): string | null {
  if (e.repeat || e.altKey) return null;
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) return 'save';
  if (e.metaKey || e.ctrlKey) return null;
  if (typing) return e.key === 'Escape' ? 'esc' : null;
  return e.key.length === 1 ? e.key.toLowerCase() : null;
}

/** Listen for shortcuts while mounted: key → what it does (Shift held = undo, where that makes sense). */
export function useKeys(keys: Record<string, (shift: boolean) => void>) {
  const ref = useRef(keys);
  ref.current = keys;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('.selpop')) return; // a dropdown is open: let it have the keys
      const el = e.target as HTMLElement;
      const k = shortcut(e, !!el.closest?.('input, textarea, select, [contenteditable]'));
      if (k === 'esc') return el.blur();
      const f = k ? ref.current[k] : undefined;
      if (!f) return;
      e.preventDefault();
      f(e.shiftKey);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}
