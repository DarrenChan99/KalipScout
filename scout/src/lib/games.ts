// Scouting forms per season. Point values come from each season's Competition Manual,
// section 10.5 (Table 10-2). Re-check after each Team Update.
//
// A scout watches ONE robot, so most counters are "what this robot did".
// Many achievements score for the whole alliance; the two scouts on an alliance add up to the alliance total.

export type Phase = 'auto' | 'tele' | 'eg';

export interface Field {
  id: string;
  label: string;
  phase: Phase;
  kind: 'count' | 'bool' | 'choice';
  points: number; // per count / when true
  choices?: { label: string; points: number }[];
  hint?: string;
}

export interface Game {
  season: number;
  name: string;
  fields: Field[];
  capabilities: string[];
  /** Fields that count shots/launches. Alliance-wide points are credited to robots by their share of these. */
  shots: string[];
  note?: string;
}

const BIOBUZZ: Game = {
  season: 2026,
  name: 'BIOBUZZ',
  fields: [
    { id: 'aLeave', label: 'Leave', phase: 'auto', kind: 'bool', points: 3, hint: 'Off the perimeter wall at end of auto' },
    { id: 'aPark', label: 'Auto park', phase: 'auto', kind: 'bool', points: 5, hint: 'Partly in the loading zone at end of auto' },
    { id: 'aLaunch', label: 'Launched into cell', phase: 'auto', kind: 'count', points: 0, hint: 'Pollen/nectar this robot launched. Counts toward its share of the hive points' },
    { id: 'tLaunch', label: 'Launched into cell', phase: 'tele', kind: 'count', points: 0, hint: 'Counts toward its share of the hive points' },
    { id: 'tFlower', label: 'Flower pieces', phase: 'tele', kind: 'count', points: 2, hint: 'Pollen/nectar placed in a flower your alliance owns' },
    { id: 'tGarden', label: 'Garden pieces', phase: 'tele', kind: 'count', points: 1 },
    { id: 'ePark', label: 'Teleop park', phase: 'eg', kind: 'bool', points: 5, hint: 'Partly in the loading zone at the end' },
  ],
  capabilities: ['Launches into hive', 'Places in flowers', 'Scores garden', 'Parks in auto', 'Parks at end', 'Plays defense'],
  shots: ['aLaunch', 'tLaunch'],
  note: "Hive tips aren't on the form: it's hard to see whose launch tipped the hive. Tips, the bottom-nectar bonus and pieces left in the cell score for the whole alliance; KalipScout credits them to each robot by its share of the alliance's launches.",
};

const DECODE: Game = {
  season: 2025,
  name: 'DECODE',
  fields: [
    { id: 'aLeave', label: 'Leave', phase: 'auto', kind: 'bool', points: 3, hint: 'Off every launch line at end of auto' },
    { id: 'aClass', label: 'Classified', phase: 'auto', kind: 'count', points: 3 },
    { id: 'aOver', label: 'Overflow', phase: 'auto', kind: 'count', points: 1 },
    { id: 'tClass', label: 'Classified', phase: 'tele', kind: 'count', points: 3 },
    { id: 'tOver', label: 'Overflow', phase: 'tele', kind: 'count', points: 1 },
    { id: 'tDepot', label: 'Depot', phase: 'tele', kind: 'count', points: 1 },
    {
      id: 'eBase', label: 'Base', phase: 'eg', kind: 'choice', points: 0,
      choices: [{ label: 'None', points: 0 }, { label: 'Partly', points: 5 }, { label: 'Fully', points: 10 }],
    },
  ],
  capabilities: ['Scores classified', 'Builds pattern', 'Uses gate', 'Full base return', 'Plays defense'],
  shots: ['aClass', 'aOver', 'tClass', 'tOver'],
  note: "Pattern points and the 2-robot base bonus (10) score for the whole alliance; KalipScout credits them to each robot by its share of the alliance's shots.",
};

// Seasons without a detailed form: scouts estimate points per phase.
const generic = (season: number, name: string): Game => ({
  season,
  name,
  fields: [
    { id: 'aPts', label: 'Auto points (estimate)', phase: 'auto', kind: 'count', points: 1 },
    { id: 'tPts', label: 'Teleop points (estimate)', phase: 'tele', kind: 'count', points: 1 },
    { id: 'ePts', label: 'Endgame points (estimate)', phase: 'eg', kind: 'count', points: 1 },
  ],
  capabilities: ['Strong auto', 'Fast cycles', 'Reliable endgame', 'Plays defense'],
  shots: [],
});

export function gameFor(season: number): Game {
  if (season === 2026) return BIOBUZZ;
  if (season === 2025) return DECODE;
  return generic(season, { 2024: 'INTO THE DEEP', 2023: 'CENTERSTAGE', 2022: 'POWERPLAY' }[season] ?? String(season));
}

export function fieldPoints(f: Field, v: number) {
  if (f.kind === 'choice') return f.choices?.[v]?.points ?? 0;
  return f.points * v;
}
