// A made-up event for trying the app when FIRST's API is unreachable. Teams and scores are random.
import type { RawEvent, RawMatch } from './api';

export const SAMPLE_CODE = 'SAMPLE';
/** Entries, boards and picklists for the sample event (demo scouting) never leave this device: sync.ts skips them. */
export const isDemoEvent = (code: string | undefined) => code === SAMPLE_CODE;
export const isDemoKey = (k: string) => k.endsWith(`_${SAMPLE_CODE}`) || k.endsWith(`:${SAMPLE_CODE}`); // board 2026_SAMPLE, picklist 2026:SAMPLE
const START = Date.parse('2026-12-05T17:00:00Z'); // first match

/** `playedRounds` of the 6 rounds have scores; the schedule is the same whatever it is. */
export function sampleEvent(playedRounds = 5): RawEvent {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return s - 3; };
  const words = ['Gear Grinders', 'Robo Lions', 'Circuit Breakers', 'Byte Force', 'Torque Titans', 'Iron Owls', 'Quantum Bees', 'Hex Nuts'];
  const N = 24;
  const str = new Map<number, number>();
  const teams = Array.from({ length: N }, (_, i) => {
    const n = 4000 + Math.floor(rnd() * 25000);
    str.set(n, 25 + rnd() * 70);
    return { teamNumber: n, team: { name: `${words[i % words.length]}${i >= words.length ? ` ${Math.ceil((i + 1) / words.length)}` : ''}` }, stats: null };
  });
  const nums = teams.map((t) => t.teamNumber);
  const matches: RawMatch[] = [];
  let id = 1;
  const rounds = 6;
  for (let r = 0; r < rounds; r++) {
    const p = [...nums].sort(() => rnd() - 0.5);
    for (let k = 0; k < N; k += 4) {
      const R = p.slice(k, k + 2), B = p.slice(k + 2, k + 4);
      const sc = (T: number[]) => {
        const np = Math.max(0, Math.round(T.reduce((a, n) => a + str.get(n)!, 0) + noise() * 14));
        const pen = rnd() < 0.3 ? 5 * Math.ceil(rnd() * 3) : 0;
        return { auto: Math.round(np * 0.3), eg: Math.round(np * 0.15), np, total: np + pen, rpA: np > 80, rpB: np > 110, rpC: np > 140 };
      };
      const played = r < playedRounds;
      const red = sc(R), blue = sc(B); // always drawn, so the schedule doesn't depend on playedRounds
      matches.push({
        id, matchNum: id, series: 0, tournamentLevel: 'Quals', description: `Qualification ${id}`, hasBeenPlayed: played,
        scheduledStartTime: new Date(START + (id - 1) * 7 * 60_000).toISOString(),
        actualStartTime: played ? new Date(START + (id - 1) * 7 * 60_000 + ((id * 37) % 240) * 1000).toISOString() : null,
        teams: [
          ...R.map((n, i) => ({ teamNumber: n, alliance: 'Red' as const, station: i ? 'Two' : 'One', noShow: false, dq: false })),
          ...B.map((n, i) => ({ teamNumber: n, alliance: 'Blue' as const, station: i ? 'Two' : 'One', noShow: false, dq: false })),
        ],
        scores: played ? { red, blue } : null,
      });
      id++;
    }
  }
  return { season: 2026, code: SAMPLE_CODE, name: 'Sample Qualifier (made-up data)', start: '2026-12-05', end: '2026-12-05', type: 'Qualifier', teams, matches };
}
