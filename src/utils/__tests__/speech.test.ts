import { describe, it, expect } from 'vitest';
import { REGION_VOICES, paidVoice } from '../speech';

describe('which paid voice reads', () => {
  it('Vietnamese with a region: that region\'s made voice, by gender and second speaker', () => {
    expect(paidVoice('Vietnamese', { gender: 'female', nth: 0 }, 'north')).toEqual({ made: REGION_VOICES.north.female[0] });
    expect(paidVoice('Vietnamese', { gender: 'male', nth: 1 }, 'south')).toEqual({ made: REGION_VOICES.south.male[1] });
  });
  it('English, or no region: the plain voice', () => {
    expect(paidVoice('English', { gender: 'female', nth: 0 }, 'south')).toEqual({ name: 'Kore' });
    expect(paidVoice('Vietnamese', { gender: 'male', nth: 0 })).toEqual({ name: 'Charon' });
  });
  it('eight different made voices', () => {
    const ids = Object.values(REGION_VOICES).flatMap(g => [...g.female, ...g.male]);
    expect(new Set(ids).size).toBe(8);
    ids.forEach(id => expect(id).toMatch(/^voice_[a-z0-9]+$/));
  });
});
