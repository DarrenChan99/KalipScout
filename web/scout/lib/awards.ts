// How each award looks. Keyed on FTCScout's AwardType; the color says what kind of award it is (DESIGN.md).
import type { IconName } from '@/components/Icon';

type Look = { icon: IconName; tone: 'honor' | 'robot' | 'people' | 'silver' };
const honor = (icon: IconName): Look => ({ icon, tone: 'honor' });
const robot = (icon: IconName): Look => ({ icon, tone: 'robot' });
const people = (icon: IconName): Look => ({ icon, tone: 'people' });
const silver = (icon: IconName): Look => ({ icon, tone: 'silver' });

const LOOK: Record<string, Look> = {
  Inspire: honor('inspire'), Winner: honor('winner'), DivisionWinner: honor('winner'),
  Think: robot('think'), Design: robot('design'), Innovate: robot('innovate'), Control: robot('control'),
  Connect: people('connect'), Reach: people('reach'), Sustain: people('sustain'), Motivate: people('motivate'), Promote: people('promote'),
  Compass: people('compass'), DeansListFinalist: people('deans'), DeansListSemiFinalist: people('deans'), DeansListWinner: people('deans'),
  Finalist: silver('finalist'), DivisionFinalist: silver('finalist'), ConferenceFinalist: silver('finalist'),
  JudgesChoice: silver('judges'), TopRanked: silver('rank'),
};
export const awardLook = (type: string): Look => LOOK[type] ?? silver('ribbon');
