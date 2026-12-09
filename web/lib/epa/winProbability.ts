// Ported from statcube (github.com/kleongf/statcube) src/lib/winProbability.js by kleongf.
// Alliance score ~ Normal(sum EPA, a * sum^p); P(red wins) = P(red - blue > 0).

export type SigmaParams = { a: number; p: number };

// statcube pipeline/conftest.py SEASON_2025 total params.
// ponytail: 2025 stand-in until we fit 2026 ourselves (kscout/epa fit_params port).
export const SEASON_PARAMS: SigmaParams = { a: 2.1482, p: 0.6543 };

function erf(x: number) {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return sign * (1 - poly * Math.exp(-ax * ax));
}
export const normalCDF = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));

const sum = (xs: (number | null | undefined)[]) => xs.reduce<number>((s, x) => s + (x ?? 0), 0);

export const scoreSigma = (epaSum: number, p: SigmaParams) => p.a * Math.pow(Math.max(1, epaSum), p.p);

export function redWinProb(red: (number | null | undefined)[], blue: (number | null | undefined)[], p: SigmaParams) {
  const r = sum(red), b = sum(blue);
  if (r === b) return 0.5; // exact, avoids erf's 1e-9 approximation error at 0
  const z = (b - r) / Math.hypot(scoreSigma(r, p), scoreSigma(b, p));
  return 1 - normalCDF(z);
}
