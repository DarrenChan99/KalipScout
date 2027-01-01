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
  /** Fields that count hive tips. Shown on the team page, worth no points: the official score already has them. */
  tips?: string[];
  note?: string;
}

/** On every season's form: does the robot line itself up to score (vision/odometry) instead of the driver doing it? No points. */
export const AUTO_ALIGN: Field = {
  id: 'align', label: 'Auto align', phase: 'tele', kind: 'choice', points: 0,
  choices: [{ label: 'No', points: 0 }, { label: 'Sometimes', points: 0 }, { label: 'Every time', points: 0 }],
  hint: 'Does the robot line itself up to score on its own (camera or odometry), instead of the driver steering it into place?',
};

const BIOBUZZ: Game = {
  season: 2026,
  name: 'BIOBUZZ',
  fields: [
    { id: 'aLeave', label: 'Leave', phase: 'auto', kind: 'bool', points: 3, hint: 'Off the perimeter wall at end of auto' },
    { id: 'aPark', label: 'Auto park', phase: 'auto', kind: 'bool', points: 5, hint: 'Partly in the loading zone at end of auto' },
    { id: 'aLaunch', label: 'Launched into cell', phase: 'auto', kind: 'count', points: 0, hint: 'Pollen/nectar this robot launched. Counts toward its share of the hive points' },
    { id: 'aTip', label: 'Hive tips', phase: 'auto', kind: 'count', points: 0, hint: 'Times the hive tipped on this robot\'s launch. Skip it if you can\'t tell whose launch did it. Adds no points: tips are already shared out by launches' },
    { id: 'tLaunch', label: 'Launched into cell', phase: 'tele', kind: 'count', points: 0, hint: 'Counts toward its share of the hive points' },
    { id: 'tFlower', label: 'Flower pieces', phase: 'tele', kind: 'count', points: 2, hint: 'Pollen/nectar placed in a flower your alliance owns' },
    { id: 'tGarden', label: 'Garden pieces', phase: 'tele', kind: 'count', points: 1 },
    { id: 'tTip', label: 'Hive tips', phase: 'tele', kind: 'count', points: 0, hint: 'Times the hive tipped on this robot\'s launch. Skip it if you can\'t tell whose launch did it. Adds no points: tips are already shared out by launches' },
    { id: 'ePark', label: 'Teleop park', phase: 'eg', kind: 'bool', points: 5, hint: 'Partly in the loading zone at the end' },
  ],
  capabilities: ['Launches into hive', 'Places in flowers', 'Scores garden', 'Parks in auto', 'Parks at end', 'Plays defense'],
  shots: ['aLaunch', 'tLaunch'],
  tips: ['aTip', 'tTip'],
  note: "Count a hive tip only when you saw this robot's launch cause it. Counting one adds no points here: tips, the bottom-nectar bonus and pieces left in the cell score for the whole alliance; KalipScout credits them to each robot by its share of the alliance's launches.",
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

const withAlign = (g: Game): Game => ({ ...g, fields: [...g.fields, AUTO_ALIGN] });
const FORMS = new Map<number, Game>([[2026, withAlign(BIOBUZZ)], [2025, withAlign(DECODE)]]);

export function gameFor(season: number): Game {
  const g = FORMS.get(season);
  if (g) return g;
  return withAlign(generic(season, { 2024: 'INTO THE DEEP', 2023: 'CENTERSTAGE', 2022: 'POWERPLAY' }[season] ?? String(season)));
}

export function fieldPoints(f: Field, v: number) {
  if (f.kind === 'choice') return f.choices?.[v]?.points ?? 0;
  return f.points * v;
}
