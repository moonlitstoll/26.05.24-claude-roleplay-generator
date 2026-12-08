// Playback speed. The range 0.5-2.0 is the same as the old 16-step grid; only the way of picking changed
// (taken from the script app): the six common speeds are one tap, anything between is -/+ 0.1.
export const RATE_MIN = 0.5;
export const RATE_MAX = 2.0;
export const RATE_STEP = 0.1;
export const RATE_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

const round2 = (r: number) => Math.round(r * 100) / 100;

export function clampRate(r: unknown): number {
  const n = Number(r);
  if (r === null || r === '' || !Number.isFinite(n)) return 1.0;
  return round2(Math.min(RATE_MAX, Math.max(RATE_MIN, n)));
}

/** dir = -1 | +1. A value off the 0.1 grid (0.75) just moves by 0.1 (0.85). */
export function stepRate(r: number, dir: number): number {
  return clampRate(clampRate(r) + Math.sign(dir) * RATE_STEP);
}

/** "1x", "0.75x", "1.5x": trailing zeros dropped so it fits a narrow button. */
export function fmtRate(r: number): string {
  return `${String(round2(clampRate(r)))}x`;
}
