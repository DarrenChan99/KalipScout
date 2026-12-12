// Demo scouting (/scout/demo): the real forms on the made-up sample event. Anything saved for that event
// stays on this device: sync.ts never sends it to the team.
import { createContext, useContext } from 'react';

export const DemoContext = createContext(false);
export const useDemo = () => useContext(DemoContext);

