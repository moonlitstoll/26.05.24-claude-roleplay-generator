import { describe, expect, it } from 'vitest';
import { normalizeComposeLanguage, normalizeComposeMode, normalizeTurnCount } from '../composeChoices';

describe('compose choices kept on the phone', () => {
  it('keeps a stored kind, else a conversation', () => {
    expect(normalizeComposeMode('analysis')).toBe('analysis');
    expect(normalizeComposeMode('roleplay')).toBe('roleplay');
    expect(normalizeComposeMode(null)).toBe('roleplay');
    expect(normalizeComposeMode('other')).toBe('roleplay');
  });

  it('keeps a stored language, else Vietnamese', () => {
    expect(normalizeComposeLanguage('English')).toBe('English');
    expect(normalizeComposeLanguage(undefined)).toBe('Vietnamese');
    expect(normalizeComposeLanguage('Korean')).toBe('Vietnamese');
  });

  it('keeps a stored number of exchanges, monologue included, else 3', () => {
    expect(normalizeTurnCount('0')).toBe(0);
    expect(normalizeTurnCount('5')).toBe(5);
    expect(normalizeTurnCount(null)).toBe(3);
    expect(normalizeTurnCount('')).toBe(3);
    expect(normalizeTurnCount('7')).toBe(3);
    expect(normalizeTurnCount('2.5')).toBe(3);
    expect(normalizeTurnCount('abc')).toBe(3);
  });
});
