// Placement and saved-value rules of the one-hand buttons. Numbers are written out for a usual phone
// script-area height, so changing a constant makes these fail instead of moving with it.
import { describe, it, expect } from 'vitest';
import {
  placeFloat, clampFloatTop, normalizeFloatSide, FLOAT_ORDER, DEFAULT_FLOAT_ALPHA, DEFAULT_FLOAT_SIDE, clampFloatAlpha,
} from '../floatTransport';

describe('placeFloat', () => {
  it('at 520px and 60%, the middle of the set is at 312px', () => {
    // 5 buttons x 44 + 4 gaps x 8 = 252 -> top = 312 - 126
    expect(placeFloat({ areaH: 520, topPct: 60 })).toEqual({ top: 186, size: 44, gap: 8, height: 252 });
  });
  it('the lowest choice (90%) stops above the progress line', () => {
    expect(placeFloat({ areaH: 520, topPct: 90 }).top).toBe(248); // 520 - 20 - 252
  });
  it('the highest choice (10%) does not leave the area', () => {
    expect(placeFloat({ areaH: 520, topPct: 10 }).top).toBe(8);
  });
  it('a short area shrinks gaps and buttons so all fit', () => {
    const r = placeFloat({ areaH: 250, topPct: 60 });
    expect(r).toEqual({ top: 9, size: 41, gap: 4, height: 221 });
    expect(r.top + r.height).toBeLessThanOrEqual(250 - 20);
  });
  it('never smaller than 30px, and then sits at the top', () => {
    expect(placeFloat({ areaH: 150, topPct: 60 })).toEqual({ top: 8, size: 30, gap: 4, height: 166 });
  });
  it('a broken height value counts as 60%', () => {
    expect(placeFloat({ areaH: 520, topPct: 'abc' }).top).toBe(186);
    expect(placeFloat({ areaH: 520, topPct: undefined }).top).toBe(186);
  });
});

describe('saved values', () => {
  it('side is off, left or right; anything else is off (the default)', () => {
    expect(DEFAULT_FLOAT_SIDE).toBe('off');
    expect(normalizeFloatSide('left')).toBe('left');
    expect(normalizeFloatSide('right')).toBe('right');
    for (const bad of [null, undefined, '', 'top', 'LEFT', 'true']) expect(normalizeFloatSide(bad), String(bad)).toBe('off');
  });
  it('height is kept within 10-90, and 60 when not a number', () => {
    expect(clampFloatTop('35')).toBe(35);
    expect(clampFloatTop(0)).toBe(10);
    expect(clampFloatTop(500)).toBe(90);
    expect(clampFloatTop('x')).toBe(60);
    expect(clampFloatTop(null)).toBe(60);
  });
  it('strength is 10-60% in steps of 10, 20% by default', () => {
    expect(DEFAULT_FLOAT_ALPHA).toBe(20);
    expect(clampFloatAlpha('40')).toBe(40);
    expect(clampFloatAlpha(34)).toBe(30);
    expect(clampFloatAlpha(35)).toBe(40);
    expect(clampFloatAlpha(5)).toBe(10);
    expect(clampFloatAlpha(100)).toBe(60);
    expect(clampFloatAlpha('abc')).toBe(20);
  });
  it('order from the top: translation view, prev, play, next, repeat', () => {
    expect(FLOAT_ORDER).toEqual(['analysis', 'prev', 'play', 'next', 'repeat']);
  });
});
