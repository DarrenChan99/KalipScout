// Award history for the predictor: past seasons from awardHistory.json, this season's awards live from FTCScout.
import { useEffect, useState } from 'react';
import { gql } from './ftcscout.ts';
import { JUDGED, type AwardEvent, type AwardModel } from './awardModel.ts';

/** stale: this season's awards couldn't be loaded, so `events` may be missing some. */
export type AwardData = { model: AwardModel; events: AwardEvent[]; stale: boolean };
const FRESH = 6 * 3600_000;

/** One copy of each event, the live one if there are two, oldest first. */
export function mergeEvents(past: AwardEvent[], live: AwardEvent[]): AwardEvent[] {
  const by = new Map([...past, ...live].map((e) => [`${e.season}/${e.code}`, e]));
  return [...by.values()].sort((a, b) => a.start.localeCompare(b.start));
}

export function readCache(raw: string | null, now: number): { events: AwardEvent[]; fresh: boolean } | null {
  try {
    const v = JSON.parse(raw || 'null');
    if (typeof v?.at !== 'number' || !Array.isArray(v.events)) return null;
    if (!v.events.every((e: AwardEvent) => e?.start && Array.isArray(e.teams) && Array.isArray(e.awards))) return null;
    return { events: v.events, fresh: now - v.at < FRESH };
  } catch { return null; }
}

async function fetchSeason(season: number): Promise<AwardEvent[]> {
  const d = await gql<{ eventsSearch: { code: string; type: string; start: string; teams: { teamNumber: number }[]; awards: { type: string; placement: number; teamNumber: number }[] }[] }>(
    'query($s:Int!){ eventsSearch(season:$s, region:USCANO, limit:200){ code type start teams{ teamNumber } awards{ type placement teamNumber } } }', { s: season });
  return d.eventsSearch.map((e): AwardEvent => {
    const awards = e.awards.filter((a) => JUDGED.includes(a.type)).map((a): [string, number, number] => [a.type, a.placement, a.teamNumber]);
    return { season, code: e.code, start: e.start, type: e.type, teams: [...new Set([...e.teams.map((t) => t.teamNumber), ...awards.map((a) => a[2])])], awards };
  }).filter((e) => e.teams.length);
}

async function load(): Promise<AwardData> {
  const [json, { SEASONS }] = await Promise.all([import('./awardHistory.json'), import('./api')]);
  const model = json.default as unknown as AwardModel, season = SEASONS[0].year, key = `ftcscout:awards:${season}`;
  let cached: ReturnType<typeof readCache> = null;
  try { cached = readCache(localStorage.getItem(key), Date.now()); } catch { /* storage blocked */ }
  let live = cached?.events ?? [], stale = false;
  if (!cached?.fresh) {
    try {
      live = await fetchSeason(season);
      try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), events: live })); } catch { /* full or blocked */ }
    } catch { stale = true; }
  }
  return { model, events: mergeEvents(model.events, live), stale };
}

let kept: Promise<AwardData> | null = null;
/** Shared by every screen; a load that came back stale is tried again next time. */
export function loadAwards(): Promise<AwardData> {
  kept ??= load().then((d) => { if (d.stale) kept = null; return d; }, (e) => { kept = null; throw e; });
  return kept;
}

/** null while loading, 'err' if even the saved history couldn't be loaded. */
export function useAwards(): AwardData | 'err' | null {
  const [data, setData] = useState<AwardData | 'err' | null>(null);
  useEffect(() => {
    let live = true;
    loadAwards().then((d) => live && setData(d), () => live && setData('err'));
    return () => { live = false; };
  }, []);
  return data;
}
