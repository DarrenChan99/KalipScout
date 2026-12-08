// Same numbers as kscout/game.py. Field inches, origin audience-left, y away from the audience.
export const FIELD = 144;
export const AUTO_END = 30;
export const TELEOP_START = 38;
export const MATCH_END = 158;
export const FLOWER_UNLOCK = MATCH_END - 60;

export const LOADING_ZONE = {
  red: [0, 97, 11, 120],
  blue: [133, 24, 144, 47],
} as const;

export const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "[—]");
export const fmtT = (t: number) => {
  const s = Math.max(0, t);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};
