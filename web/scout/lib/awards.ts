// How each award looks. Keyed on FTCScout's AwardType. tone = what kind of award; color = its own color (spec 012 FR-6).
import type { IconName } from '@/components/Icon';

type Tone = 'honor' | 'robot' | 'people' | 'silver';
type Look = { icon: IconName; tone: Tone; color: string };
const TONE: Record<Tone, string> = { honor: '#F59BFF', robot: '#7CC8FF', people: '#FF8FC1', silver: '#D3DAE6' };
const COLOR: Record<string, string> = {
  Winner: '#FFC94D', DivisionWinner: '#FFC94D', Finalist: '#D3DAE6', DivisionFinalist: '#D3DAE6', ConferenceFinalist: '#D3DAE6',
  Inspire: '#F59BFF', Think: '#7CC8FF', Connect: '#FF8FC1', Innovate: '#5FE0CF', Control: '#A98BFF', Motivate: '#FFAD7A', Design: '#E4EE7A',
};
const look = (tone: Tone) => (icon: IconName) => ({ icon, tone });
const honor = look('honor'), robot = look('robot'), people = look('people'), silver = look('silver');

const LOOK: Record<string, { icon: IconName; tone: Tone }> = {
  Inspire: honor('inspire'), Winner: honor('winner'), DivisionWinner: honor('winner'),
  Think: robot('think'), Design: robot('design'), Innovate: robot('innovate'), Control: robot('control'),
  Connect: people('connect'), Reach: people('reach'), Sustain: people('sustain'), Motivate: people('motivate'), Promote: people('promote'),
  Compass: people('compass'), DeansListFinalist: people('deans'), DeansListSemiFinalist: people('deans'), DeansListWinner: people('deans'),
  Finalist: silver('winner'), DivisionFinalist: silver('winner'), ConferenceFinalist: silver('winner'),
  JudgesChoice: silver('judges'), TopRanked: silver('rank'),
};
export const awardLook = (type: string): Look => {
  const l = LOOK[type] ?? silver('ribbon');
  return { ...l, color: COLOR[type] ?? TONE[l.tone] };
};
