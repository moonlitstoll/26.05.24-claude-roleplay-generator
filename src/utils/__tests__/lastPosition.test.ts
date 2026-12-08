import { describe, it, expect } from 'vitest';
import { decodeLastPosition, encodeLastPosition, resumeIndex } from '../lastPosition';

describe('where the user was listening', () => {
  it('round-trips a roleplay and a line', () => {
    expect(decodeLastPosition(encodeLastPosition('s-1', 3))).toEqual({ id: 's-1', index: 3 });
  });
  it('nothing to remember without a roleplay or before the first line', () => {
    expect(encodeLastPosition(undefined, 2)).toBeNull();
    expect(encodeLastPosition('s-1', -1)).toBeNull();
  });
  it('broken saved values are ignored', () => {
    for (const bad of [null, '', 'x', '{}', '{"id":"s","index":-2}', '{"id":"","index":1}', '{"id":"s","index":1.5}']) {
      expect(decodeLastPosition(bad), String(bad)).toBeNull();
    }
  });
  it('opens at the first line if the roleplay is now shorter', () => {
    expect(resumeIndex({ id: 's', index: 2 }, 4)).toBe(2);
    expect(resumeIndex({ id: 's', index: 4 }, 4)).toBe(0);
  });
});
