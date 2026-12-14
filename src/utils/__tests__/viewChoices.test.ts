import { describe, expect, it } from 'vitest';
import { decodeFlag, encodeFlag } from '../viewChoices';

describe('view choices kept on the phone', () => {
  it('reads back what was stored', () => {
    expect(decodeFlag(encodeFlag(true), false)).toBe(true);
    expect(decodeFlag(encodeFlag(false), true)).toBe(false);
  });

  it('falls back when nothing or something else is stored', () => {
    expect(decodeFlag(null, true)).toBe(true);
    expect(decodeFlag(undefined, false)).toBe(false);
    expect(decodeFlag('yes', true)).toBe(true);
    expect(decodeFlag('', false)).toBe(false);
  });
});
