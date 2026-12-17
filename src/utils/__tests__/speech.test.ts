import { describe, it, expect } from 'vitest';
import { FREE_VOICES, REGION_VOICES, paidVoice } from '../speech';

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

describe('which free voice reads', () => {
  it('a plain voice by gender, never a changed one', () => {
    for (const lang of Object.values(FREE_VOICES)) {
      lang.female.forEach(v => expect(v).toMatch(/^[a-z]{2}-[A-Z]{2}-\w+Neural$/));
      lang.male.forEach(v => expect(v).toMatch(/^[a-z]{2}-[A-Z]{2}-\w+Neural$/));
    }
    expect(FREE_VOICES.Vietnamese.female).toEqual(['vi-VN-HoaiMyNeural', 'vi-VN-HoaiMyNeural']);
    expect(FREE_VOICES.Vietnamese.male).toEqual(['vi-VN-NamMinhNeural', 'vi-VN-NamMinhNeural']);
  });
});
