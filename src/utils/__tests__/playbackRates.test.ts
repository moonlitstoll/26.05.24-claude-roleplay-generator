import { describe, it, expect } from 'vitest';
import { RATE_PRESETS, clampRate, fmtRate, stepRate } from '../playbackRates';
import { normalizeSpeed } from '../playlist';

describe('speed picker', () => {
  it('six one-tap speeds', () => {
    expect(RATE_PRESETS).toEqual([0.5, 0.75, 1, 1.25, 1.5, 2]);
  });
  it('-/+ moves by 0.1 and stops at 0.5 and 2.0', () => {
    expect(stepRate(1, 1)).toBe(1.1);
    expect(stepRate(1, -1)).toBe(0.9);
    expect(stepRate(0.75, 1)).toBe(0.85);
    expect(stepRate(2, 1)).toBe(2);
    expect(stepRate(0.5, -1)).toBe(0.5);
  });
  it('labels drop trailing zeros', () => {
    expect(fmtRate(1)).toBe('1x');
    expect(fmtRate(0.75)).toBe('0.75x');
    expect(fmtRate(1.5)).toBe('1.5x');
  });
  it('broken values become 1x', () => {
    expect(clampRate('abc')).toBe(1);
    expect(clampRate(null)).toBe(1);
    expect(clampRate(9)).toBe(2);
  });
  it('a saved 0.75 comes back as 0.75, not 0.8', () => {
    expect(normalizeSpeed('0.75')).toBe(0.75);
    expect(normalizeSpeed('1.25')).toBe(1.25);
  });
});
