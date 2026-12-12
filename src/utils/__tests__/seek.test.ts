import { describe, it, expect } from 'vitest';
import { clockText, lineStart, spotAt, trackLength } from '../seek';

// Line 1 has no voice, so it is not in the list.
const timeline = [
  { index: 0, start: 0, end: 2 },
  { index: 2, start: 2.2, end: 4 },
  { index: 3, start: 4.2, end: 6 },
];

describe('a place on the progress bar', () => {
  it('is the line playing there, and how far into it', () => {
    expect(spotAt(timeline, 3)).toEqual({ index: 2, time: 3, offset: expect.closeTo(0.8) });
  });
  it('in the silence between two lines is the start of the next one', () => {
    expect(spotAt(timeline, 2.1)).toEqual({ index: 2, time: 2.2, offset: 0 });
  });
  it('stays inside the roleplay at both ends', () => {
    expect(spotAt(timeline, -5)).toEqual({ index: 0, time: 0, offset: 0 });
    const end = spotAt(timeline, 99)!;
    expect(end.index).toBe(3);
    expect(end.time).toBeLessThan(6);
  });
  it('is nothing before the voices are there', () => {
    expect(spotAt([], 1)).toBeNull();
    expect(spotAt(timeline, NaN)).toBeNull();
    expect(trackLength([])).toBe(0);
  });
  it('line starts count from the top of the roleplay', () => {
    expect(lineStart(timeline, 3)).toBe(4.2);
    expect(lineStart(timeline, 1)).toBe(0);
  });
});

describe('clock', () => {
  it('shows minutes and seconds', () => {
    expect([0, 9.9, 75.4, 600].map(clockText)).toEqual(['0:00', '0:09', '1:15', '10:00']);
    expect(clockText(NaN)).toBe('0:00');
  });
});
